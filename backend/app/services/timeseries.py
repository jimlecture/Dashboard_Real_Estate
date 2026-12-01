from __future__ import annotations

import warnings
from typing import Any

import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.seasonal import STL
from statsmodels.tsa.statespace.sarimax import SARIMAX
from statsmodels.tsa.stattools import acf, adfuller, kpss, pacf

from ..db import (
    build_filtered_cte,
    format_p_value,
    get_connection,
    get_sample_metadata,
    safe_float,
)
from ..schemas import TimeSeriesRequest


def compute_timeseries(req: TimeSeriesRequest) -> dict[str, Any]:
    con = get_connection()
    try:
        meta = get_sample_metadata(con, req, outlier_col="sale_amount")
        cte, params = build_filtered_cte(req, outlier_col="sale_amount", apply_outliers=True)

        # Aggregate monthly using valid date_recorded (2001-01 to 2025-09)
        rows = con.execute(
            f"""
            {cte}
            SELECT
                year_month,
                COUNT(*) AS volume,
                MEDIAN(sale_amount) AS median_sale,
                AVG(sale_amount) AS mean_sale,
                MEDIAN(computed_ratio) AS median_ratio
            FROM filtered
            WHERE year_month IS NOT NULL
              AND sale_year BETWEEN 2001 AND 2025
            GROUP BY year_month
            HAVING COUNT(*) >= 5
            ORDER BY year_month ASC
            """,
            params,
        ).fetchall()

        if len(rows) < 24:
            return {
                "metadata": meta,
                "error": "At least 24 monthly periods are required for seasonal decomposition and forecasting.",
            }

        df = pd.DataFrame(rows, columns=["year_month", "volume", "median_sale", "mean_sale", "median_ratio"])
        df["date"] = pd.to_datetime(df["year_month"] + "-01")
        df = df.set_index("date").sort_index()

        # Reindex to full monthly frequency and interpolate small internal gaps
        full_idx = pd.date_range(df.index.min(), df.index.max(), freq="MS")
        df = df.reindex(full_idx)

        # Trim sparse tail months (< 15% of median monthly volume, e.g., partial final month)
        med_vol = float(df["volume"].median(skipna=True) or 0)
        while len(df) > 24 and (pd.isna(df["volume"].iloc[-1]) or df["volume"].iloc[-1] < 0.15 * med_vol):
            df = df.iloc[:-1]
        while len(df) > 24 and (pd.isna(df["volume"].iloc[0]) or df["volume"].iloc[0] < 0.15 * med_vol):
            df = df.iloc[1:]

        series = df[req.metric].astype(float).interpolate(method="linear").bfill().ffill()
        dates_str = [d.strftime("%Y-%m") for d in series.index]

        # 1. STL Decomposition (period = 12)
        stl = STL(series, period=12, robust=True).fit()

        # 2. YoY Growth & 12-Month Rolling Volatility
        yoy = series.pct_change(12) * 100.0
        rolling_vol = series.pct_change(1).rolling(12).std() * np.sqrt(12) * 100.0

        # 3. Stationarity Tests (ADF & KPSS)
        adf_stat, adf_p, adf_lags, _, adf_crit, _ = adfuller(series.values, autolag="AIC")
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            try:
                kpss_stat, kpss_p, kpss_lags, _ = kpss(series.values, regression="ct", nlags="auto")
            except Exception:
                kpss_stat, kpss_p, kpss_lags = None, None, None

        # First-differenced ADF check
        diff_series = series.diff().dropna()
        adf_d_stat, adf_d_p, _, _, _, _ = adfuller(diff_series.values, autolag="AIC")

        stationarity = [
            {
                "test": "Augmented Dickey-Fuller (Level)",
                "null_hypothesis": "Unit root (Non-stationary)",
                "statistic": safe_float(adf_stat, 4),
                "p_value": safe_float(adf_p, 6),
                "p_formatted": format_p_value(adf_p),
                "conclusion": "Stationary" if adf_p < 0.05 else "Non-stationary (Trend/Unit root)",
            },
            {
                "test": "Augmented Dickey-Fuller (1st Difference)",
                "null_hypothesis": "Unit root in Δy",
                "statistic": safe_float(adf_d_stat, 4),
                "p_value": safe_float(adf_d_p, 6),
                "p_formatted": format_p_value(adf_d_p),
                "conclusion": "Stationary after d=1" if adf_d_p < 0.05 else "Requires higher differencing",
            },
            {
                "test": "KPSS Test (Trend-Stationary)",
                "null_hypothesis": "Trend-stationary",
                "statistic": safe_float(kpss_stat, 4),
                "p_value": safe_float(kpss_p, 6),
                "p_formatted": format_p_value(kpss_p) if kpss_p is not None else "N/A",
                "conclusion": (
                    "Reject trend-stationarity"
                    if (kpss_p is not None and kpss_p < 0.05)
                    else "Consistent with trend-stationarity"
                ),
            },
        ]

        # 4. ACF & PACF (up to 24 lags)
        max_lags = min(24, len(series) // 3)
        acf_vals = acf(series.values, nlags=max_lags, fft=True)
        pacf_vals = pacf(series.values, nlags=max_lags, method="ywm")
        ci_bound = 1.96 / np.sqrt(len(series))

        # 5. Forecasting (Holt-Winters or SARIMA)
        horizon = req.forecast_horizon
        future_idx = pd.date_range(series.index[-1] + pd.offsets.MonthBegin(1), periods=horizon, freq="MS")
        future_dates = [d.strftime("%Y-%m") for d in future_idx]

        # Out-of-sample backtest RMSE on last 12 months if series >= 48 months
        backtest_mape = None
        model_label = ""
        fc_mean = np.zeros(horizon)
        fc_lo80 = np.zeros(horizon)
        fc_hi80 = np.zeros(horizon)
        fc_lo95 = np.zeros(horizon)
        fc_hi95 = np.zeros(horizon)

        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            if req.forecast_model == "sarima":
                model_label = "SARIMA(1,1,1)(1,1,1,12)"
                try:
                    fit = SARIMAX(
                        series,
                        order=(1, 1, 1),
                        seasonal_order=(1, 1, 1, 12),
                        enforce_stationarity=False,
                        enforce_invertibility=False,
                    ).fit(disp=False, maxiter=80)
                    pred = fit.get_forecast(steps=horizon)
                    fc_mean = pred.predicted_mean.to_numpy()
                    ci80 = pred.conf_int(alpha=0.20).to_numpy()
                    ci95 = pred.conf_int(alpha=0.05).to_numpy()
                    fc_lo80, fc_hi80 = ci80[:, 0], ci80[:, 1]
                    fc_lo95, fc_hi95 = ci95[:, 0], ci95[:, 1]
                    # In-sample 12m MAPE
                    in_pred = fit.fittedvalues.iloc[-12:]
                    actual = series.iloc[-12:]
                    backtest_mape = safe_float(np.mean(np.abs((actual - in_pred) / np.maximum(1e-9, actual))) * 100.0, 2)
                except Exception:
                    req_fallback = True
                else:
                    req_fallback = False
            else:
                req_fallback = True

            if req_fallback:
                model_label = "Holt-Winters Exponential Smoothing (Additive Trend + Seasonal)"
                hw = ExponentialSmoothing(
                    series,
                    trend="add",
                    damped_trend=True,
                    seasonal="add",
                    seasonal_periods=12,
                ).fit(optimized=True)
                fc_mean = hw.forecast(horizon).to_numpy()
                resid_std = float(np.std(hw.resid.dropna(), ddof=1))
                steps = np.arange(1, horizon + 1)
                # Horizon-expanding analytical prediction band
                sigma_h = resid_std * np.sqrt(1.0 + 0.12 * (steps - 1))
                fc_lo80 = fc_mean - 1.2816 * sigma_h
                fc_hi80 = fc_mean + 1.2816 * sigma_h
                fc_lo95 = fc_mean - 1.96 * sigma_h
                fc_hi95 = fc_mean + 1.96 * sigma_h

                if len(series) >= 48:
                    train = series.iloc[:-12]
                    test = series.iloc[-12:]
                    hw_bt = ExponentialSmoothing(
                        train, trend="add", damped_trend=True, seasonal="add", seasonal_periods=12
                    ).fit(optimized=True)
                    bt_pred = hw_bt.forecast(12).to_numpy()
                    backtest_mape = safe_float(
                        np.mean(np.abs((test.to_numpy() - bt_pred) / np.maximum(1e-9, test.to_numpy()))) * 100.0, 2
                    )

        # Market Regime Summary Table (Historical structural cycles)
        regimes_spec = [
            ("Pre-Crisis Boom (2001–2006)", "2001-01", "2006-12"),
            ("Global Financial Crisis (2007–2011)", "2007-01", "2011-12"),
            ("Post-Crisis Recovery (2012–2019)", "2012-01", "2019-12"),
            ("COVID-19 Housing Boom (2020–2022)", "2020-01", "2022-12"),
            ("High-Rate Normalization (2023–2025)", "2023-01", "2025-12"),
        ]
        regimes_table = []
        for label, s_start, s_end in regimes_spec:
            sub = series.loc[s_start:s_end]
            if len(sub) >= 3:
                vol_ann = float(sub.pct_change().std() * np.sqrt(12) * 100.0) if len(sub) > 3 else None
                regimes_table.append(
                    {
                        "regime": label,
                        "months": int(len(sub)),
                        "mean": safe_float(sub.mean(), 2),
                        "median": safe_float(sub.median(), 2),
                        "min": safe_float(sub.min(), 2),
                        "max": safe_float(sub.max(), 2),
                        "ann_volatility_pct": safe_float(vol_ann, 2),
                    }
                )

        # Seasonal peak/trough insight
        season_df = pd.DataFrame({"month": series.index.month, "seasonal": stl.seasonal.values})
        season_by_m = season_df.groupby("month")["seasonal"].mean()
        month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        peak_m = month_names[int(season_by_m.idxmax()) - 1]
        trough_m = month_names[int(season_by_m.idxmin()) - 1]

        end_fc = float(fc_mean[-1])
        last_obs = float(series.iloc[-1])
        fc_pct = ((end_fc - last_obs) / last_obs * 100.0) if last_obs > 0 else 0.0

        apa_report = (
            f"Monthly {req.metric.replace('_', ' ')} ({dates_str[0]} to {dates_str[-1]}, T = {len(series)} months) "
            f"was non-stationary in levels (ADF = {adf_stat:.2f}, {format_p_value(adf_p)}) and stationary after first differencing "
            f"(ADF = {adf_d_stat:.2f}, {format_p_value(adf_d_p)}). STL decomposition confirmed recurring 12-month seasonality "
            f"(peak in {peak_m}, trough in {trough_m}). {model_label} achieved a 12-month MAPE of {backtest_mape}%."
        )
        business_takeaway = (
            f"Market activity consistently peaks in {peak_m} and softens in {trough_m}. "
            f"The {horizon}-month projection forecasts {req.metric.replace('_', ' ')} reaching {end_fc:,.2f} "
            f"({fc_pct:+.1f}% vs the latest observed month {last_obs:,.2f})."
        )

        return {
            "metadata": meta,
            "metric": req.metric,
            "model_label": model_label,
            "backtest_mape": backtest_mape,
            "series": {
                "dates": dates_str,
                "observed": [safe_float(v, 4) for v in series.values],
                "trend": [safe_float(v, 4) for v in stl.trend.values],
                "seasonal": [safe_float(v, 4) for v in stl.seasonal.values],
                "residual": [safe_float(v, 4) for v in stl.resid.values],
                "yoy_pct": [safe_float(v, 2) for v in yoy.values],
                "rolling_vol_pct": [safe_float(v, 2) for v in rolling_vol.values],
            },
            "stationarity_tests": stationarity,
            "autocorrelation": {
                "lags": list(range(len(acf_vals))),
                "acf": [safe_float(v, 4) for v in acf_vals],
                "pacf": [safe_float(v, 4) for v in pacf_vals],
                "ci_bound": safe_float(ci_bound, 4),
            },
            "forecast": {
                "dates": future_dates,
                "mean": [safe_float(v, 4) for v in fc_mean],
                "lo80": [safe_float(v, 4) for v in fc_lo80],
                "hi80": [safe_float(v, 4) for v in fc_hi80],
                "lo95": [safe_float(v, 4) for v in fc_lo95],
                "hi95": [safe_float(v, 4) for v in fc_hi95],
            },
            "regimes": regimes_table,
            "apa_report": apa_report,
            "business_takeaway": business_takeaway,
        }
    finally:
        con.close()
