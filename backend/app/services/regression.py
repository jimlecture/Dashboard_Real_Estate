from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
import statsmodels.api as sm
from scipy import stats
from statsmodels.stats.diagnostic import het_breuschpagan

from ..db import (
    build_filtered_cte,
    format_p_value,
    get_connection,
    get_sample_metadata,
    safe_float,
)
from ..schemas import RegressionRequest


def compute_regression(req: RegressionRequest) -> dict[str, Any]:
    con = get_connection()
    try:
        meta = get_sample_metadata(con, req, outlier_col="sale_amount")
        cte, params = build_filtered_cte(req, outlier_col="sale_amount", apply_outliers=True)

        # Deterministic subsample via hash for reproducible, fast regression + scatter
        df = con.execute(
            f"""
            {cte}
            SELECT
                assessed_value,
                sale_amount,
                computed_ratio,
                list_year,
                property_category
            FROM filtered
            WHERE assessed_value > 0 AND sale_amount > 0 AND computed_ratio > 0
            ORDER BY hash(serial_number, town, list_year)
            LIMIT ?
            """,
            [*params, req.sample_limit],
        ).df()

        if len(df) < 30:
            return {
                "metadata": meta,
                "error": "Insufficient valid observations (need ≥ 30) for regression modeling.",
            }

        # 1. Correlation Matrix (Pearson, Spearman, Kendall on subsample)
        num_cols = ["assessed_value", "sale_amount", "computed_ratio", "list_year"]
        labels = ["Assessed Value", "Sale Amount", "Sales Ratio", "List Year"]
        corr_df = df[num_cols].dropna()
        kendall_sub = corr_df.iloc[: min(len(corr_df), 4000)]

        corr_matrix = []
        for i, c1 in enumerate(num_cols):
            for j, c2 in enumerate(num_cols):
                if i == j:
                    p_r, s_r, k_r = 1.0, 1.0, 1.0
                else:
                    p_r = float(stats.pearsonr(corr_df[c1], corr_df[c2])[0])
                    s_r = float(stats.spearmanr(corr_df[c1], corr_df[c2])[0])
                    k_r = float(stats.kendalltau(kendall_sub[c1], kendall_sub[c2])[0])
                corr_matrix.append(
                    {
                        "var_x": labels[i],
                        "var_y": labels[j],
                        "pearson": safe_float(p_r, 4),
                        "spearman": safe_float(s_r, 4),
                        "kendall": safe_float(k_r, 4),
                    }
                )

        # 2. Build Design Matrix X and Target y
        is_log = req.model_type == "log_log"
        y = np.log(df["sale_amount"].to_numpy(dtype=np.float64)) if is_log else df["sale_amount"].to_numpy(dtype=np.float64)
        x_primary = np.log(df["assessed_value"].to_numpy(dtype=np.float64)) if is_log else df["assessed_value"].to_numpy(dtype=np.float64)
        primary_name = "ln(Assessed Value)" if is_log else "Assessed Value"

        X_dict: dict[str, np.ndarray] = {primary_name: x_primary}
        if req.include_year_control and df["list_year"].nunique() > 1:
            X_dict["List Year (centered)"] = (df["list_year"] - df["list_year"].min()).to_numpy(dtype=np.float64)

        if req.include_property_controls and df["property_category"].nunique() > 1:
            top_cats = df["property_category"].value_counts().index.tolist()
            # Use most frequent category as reference baseline
            ref_cat = top_cats[0]
            for cat in top_cats[1:5]:
                col_vec = (df["property_category"] == cat).astype(np.float64).to_numpy()
                if col_vec.sum() >= 20:
                    X_dict[f"Category: {cat} (vs {ref_cat})"] = col_vec

        X_df = pd.DataFrame(X_dict)
        X_const = sm.add_constant(X_df, has_constant="add")

        # Fit primary selected model
        quantile_slopes: list[dict[str, Any]] = []
        r2 = None
        adj_r2 = None
        f_stat = None
        f_p = None
        bp_stat = None
        bp_p = None
        aic = None

        if req.model_type in ("ols", "log_log"):
            model = sm.OLS(y, X_const).fit()
            y_pred = model.fittedvalues.to_numpy()
            resid = model.resid.to_numpy()
            r2 = safe_float(model.rsquared, 4)
            adj_r2 = safe_float(model.rsquared_adj, 4)
            f_stat = safe_float(model.fvalue, 2)
            f_p = safe_float(model.f_pvalue, 6)
            aic = safe_float(model.aic, 2)
            # Breusch-Pagan Heteroscedasticity test
            try:
                bp_lm, bp_lmp, _, _ = het_breuschpagan(resid, X_const)
                bp_stat = safe_float(bp_lm, 3)
                bp_p = safe_float(bp_lmp, 6)
            except Exception:
                pass
            conf = model.conf_int()
            coef_table = [
                {
                    "term": term,
                    "coef": safe_float(model.params[term], 5),
                    "std_err": safe_float(model.bse[term], 5),
                    "t_or_z": safe_float(model.tvalues[term], 3),
                    "p_value": safe_float(model.pvalues[term], 6),
                    "p_formatted": format_p_value(float(model.pvalues[term])),
                    "ci_low": safe_float(conf.loc[term, 0], 5),
                    "ci_high": safe_float(conf.loc[term, 1], 5),
                }
                for term in model.params.index
            ]
        elif req.model_type == "huber":
            model = sm.RLM(y, X_const, M=sm.robust.norms.HuberT()).fit()
            y_pred = model.fittedvalues.to_numpy()
            resid = model.resid.to_numpy()
            # Pseudo R^2 for RLM
            ss_res = float(np.sum(resid ** 2))
            ss_tot = float(np.sum((y - np.mean(y)) ** 2))
            r2 = safe_float(1.0 - ss_res / ss_tot, 4) if ss_tot > 0 else None
            conf = model.conf_int()
            coef_table = [
                {
                    "term": term,
                    "coef": safe_float(model.params[term], 5),
                    "std_err": safe_float(model.bse[term], 5),
                    "t_or_z": safe_float(model.tvalues[term], 3),
                    "p_value": safe_float(model.pvalues[term], 6),
                    "p_formatted": format_p_value(float(model.pvalues[term])),
                    "ci_low": safe_float(conf.loc[term, 0], 5),
                    "ci_high": safe_float(conf.loc[term, 1], 5),
                }
                for term in model.params.index
            ]
        else:
            # Quantile Regression (P10, P50, P90 — report P50 as main + compare slopes across quantiles)
            q_sub = min(len(y), 15000)
            y_q = y[:q_sub]
            X_q = X_const.iloc[:q_sub]
            q_mod = sm.QuantReg(y_q, X_q)
            res_50 = q_mod.fit(q=0.5, max_iter=1500)
            y_pred = res_50.predict(X_const).to_numpy()
            resid = y - y_pred
            r2 = safe_float(res_50.prsquared, 4)
            conf = res_50.conf_int()
            coef_table = [
                {
                    "term": term,
                    "coef": safe_float(res_50.params[term], 5),
                    "std_err": safe_float(res_50.bse[term], 5),
                    "t_or_z": safe_float(res_50.tvalues[term], 3),
                    "p_value": safe_float(res_50.pvalues[term], 6),
                    "p_formatted": format_p_value(float(res_50.pvalues[term])),
                    "ci_low": safe_float(conf.loc[term, 0], 5),
                    "ci_high": safe_float(conf.loc[term, 1], 5),
                }
                for term in res_50.params.index
            ]
            for tau in [0.10, 0.25, 0.50, 0.75, 0.90]:
                fit_t = q_mod.fit(q=tau, max_iter=1500)
                ci_t = fit_t.conf_int()
                quantile_slopes.append(
                    {
                        "quantile": f"P{int(tau * 100)}",
                        "tau": tau,
                        "slope": safe_float(fit_t.params[primary_name], 5),
                        "ci_low": safe_float(ci_t.loc[primary_name, 0], 5),
                        "ci_high": safe_float(ci_t.loc[primary_name, 1], 5),
                        "pseudo_r2": safe_float(fit_t.prsquared, 4),
                    }
                )

        # Error metrics (on modeled scale + original dollar scale if log-log)
        rmse = safe_float(np.sqrt(np.mean(resid ** 2)), 4)
        mae = safe_float(np.mean(np.abs(resid)), 4)

        # Scatter sample (2,500 points max for crisp browser rendering)
        rng = np.random.default_rng(42)
        idx_sc = rng.choice(len(y), size=min(len(y), 2500), replace=False)
        scatter_x = x_primary[idx_sc]
        scatter_y = y[idx_sc]
        scatter_pred = y_pred[idx_sc]
        scatter_resid = resid[idx_sc]

        # Simple bivariate fitted line across x range for visual overlay
        biv = stats.linregress(x_primary, y)
        x_line = np.linspace(float(np.percentile(x_primary, 1)), float(np.percentile(x_primary, 99)), 60)
        y_line = biv.intercept + biv.slope * x_line

        # Q-Q of standardized residuals
        std_resid = resid / max(1e-9, float(np.std(resid, ddof=1)))
        probs = np.linspace(0.01, 0.99, 99)
        qq_theo = stats.norm.ppf(probs)
        qq_samp = np.quantile(std_resid, probs)

        # Scale-Location (sqrt(|std_resid|) vs fitted)
        sqrt_abs_std_resid = np.sqrt(np.abs(scatter_resid / max(1e-9, float(np.std(resid, ddof=1)))))

        primary_coef = next((c for c in coef_table if c["term"] == primary_name), None)
        slope_val = primary_coef["coef"] if primary_coef else None

        if req.model_type == "log_log":
            apa_report = (
                f"A log-log OLS regression (n = {len(df):,}) predicting ln(Sale Amount) from ln(Assessed Value) "
                f"explained R² = {r2} of variance (Adj. R² = {adj_r2}, RMSE = {rmse}). "
                f"The assessed-value elasticity was β = {slope_val} ({primary_coef['p_formatted'] if primary_coef else ''}), "
                f"implying a 1% increase in Assessed Value corresponds to a {slope_val:.3f}% increase in Sale Amount. "
                f"Breusch-Pagan test: LM = {bp_stat}, {format_p_value(bp_p)}."
            )
            business_takeaway = (
                f"Tax assessments track market prices with an elasticity of {slope_val:.3f} "
                f"({'slightly regressive (< 1.0), meaning higher-priced properties tend to be assessed conservatively' if (slope_val or 1) < 0.98 else 'nearly proportional (~1.0)' if (slope_val or 1) <= 1.02 else 'progressive (> 1.0)'})."
            )
        else:
            apa_report = (
                f"A {req.model_type.upper()} regression (n = {len(df):,}) yielded R² / Pseudo-R² = {r2}, "
                f"RMSE = {rmse:,.2f}, MAE = {mae:,.2f}. Primary predictor {primary_name}: β = {slope_val} "
                f"({primary_coef['p_formatted'] if primary_coef else ''})."
            )
            business_takeaway = (
                f"Each $1 increase in Assessed Value associates with an estimated ${slope_val:.2f} shift in Sale Amount "
                f"under the {req.model_type.upper()} specification (holding selected controls constant)."
            )

        return {
            "metadata": meta,
            "model_type": req.model_type,
            "n_modeled": int(len(df)),
            "x_label": primary_name,
            "y_label": "ln(Sale Amount)" if is_log else "Sale Amount ($)",
            "correlation_matrix": corr_matrix,
            "fit_summary": {
                "r_squared": r2,
                "adj_r_squared": adj_r2,
                "rmse": rmse,
                "mae": mae,
                "f_statistic": f_stat,
                "f_p_formatted": format_p_value(f_p) if f_p is not None else "N/A",
                "aic": aic,
                "breusch_pagan_lm": bp_stat,
                "breusch_pagan_p": bp_p,
                "breusch_pagan_p_formatted": format_p_value(bp_p) if bp_p is not None else "N/A",
            },
            "coefficients": coef_table,
            "quantile_slopes": quantile_slopes,
            "scatter": {
                "x": [round(float(v), 4) for v in scatter_x],
                "y": [round(float(v), 4) for v in scatter_y],
                "line_x": [round(float(v), 4) for v in x_line],
                "line_y": [round(float(v), 4) for v in y_line],
            },
            "diagnostics": {
                "fitted": [round(float(v), 4) for v in scatter_pred],
                "residuals": [round(float(v), 4) for v in scatter_resid],
                "sqrt_abs_std_resid": [round(float(v), 4) for v in sqrt_abs_std_resid],
                "qq_theoretical": [round(float(v), 4) for v in qq_theo],
                "qq_sample": [round(float(v), 4) for v in qq_samp],
            },
            "apa_report": apa_report,
            "business_takeaway": business_takeaway,
        }
    finally:
        con.close()
