import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { AcademicTable } from "../components/AcademicTable";
import { ApaCallout } from "../components/ApaCallout";
import { KpiCard } from "../components/KpiCard";
import { PublicationChart } from "../components/PublicationChart";
import { useGlobalFilter } from "../context/FilterContext";
import type { TimeSeriesResponse } from "../types/api";
import { ACADEMIC_PALETTE, fmtMetricValue, fmtNumber, fmtPct } from "../utils/format";

type TsMetric = "median_sale" | "mean_sale" | "volume" | "median_ratio";
type FcModel = "holt_winters" | "sarima";

export const TimeSeriesPage: React.FC = () => {
  const { filter, setSampleMeta } = useGlobalFilter();
  const [metric, setMetric] = useState<TsMetric>("median_sale");
  const [horizon, setHorizon] = useState<number>(18);
  const [fcModel, setFcModel] = useState<FcModel>("holt_winters");

  const [data, setData] = useState<TimeSeriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getTimeSeries({
        ...filter,
        metric,
        forecast_horizon: horizon,
        forecast_model: fcModel,
      })
      .then((res) => {
        if (!active) return;
        setData(res);
        setSampleMeta(res.metadata);
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [filter, metric, horizon, fcModel]);

  const metricLabel =
    metric === "median_sale"
      ? "Monthly Median Sale Price ($)"
      : metric === "mean_sale"
      ? "Monthly Mean Sale Price ($)"
      : metric === "volume"
      ? "Monthly Transaction Volume"
      : "Monthly Median Sales Ratio";

  const lastObs = data ? data.series.observed[data.series.observed.length - 1] : null;
  const endFc = data ? data.forecast.mean[data.forecast.mean.length - 1] : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold text-slate-900">
            05. Time Series Econometrics, STL Decomposition &amp; Forecasting
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Monthly trend-seasonal-residual decomposition, ADF/KPSS stationarity testing, ACF/PACF structure, and multi-step forecasting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Series:</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as TsMetric)}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-800"
            >
              <option value="median_sale">Monthly Median Price</option>
              <option value="mean_sale">Monthly Mean Price</option>
              <option value="volume">Monthly Transaction Volume</option>
              <option value="median_ratio">Monthly Median Sales Ratio</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Forecast Model:</span>
            <select
              value={fcModel}
              onChange={(e) => setFcModel(e.target.value as FcModel)}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-800"
            >
              <option value="holt_winters">Holt-Winters Damped Seasonal</option>
              <option value="sarima">SARIMA(1,1,1)(1,1,1,12)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Horizon:</span>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-slate-800"
            >
              <option value={12}>12 Months</option>
              <option value={18}>18 Months</option>
              <option value={24}>24 Months</option>
            </select>
          </label>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {data?.error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{data.error}</div>
      )}
      {loading && !data && (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Running STL decomposition, unit-root tests (ADF/KPSS), and forecasting model...
        </div>
      )}

      {data && !data.error && (
        <>
          <ApaCallout apaReport={data.apa_report} businessTakeaway={data.business_takeaway} />

          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
            <KpiCard
              label="Monthly Observations"
              value={`${data.series.dates.length} mos`}
              sublabel={`${data.series.dates[0]} to ${data.series.dates[data.series.dates.length - 1]}`}
              accent="slate"
            />
            <KpiCard
              label="Latest Observed"
              value={fmtMetricValue(lastObs, metric)}
              sublabel={data.series.dates[data.series.dates.length - 1]}
              accent="blue"
            />
            <KpiCard
              label={`${horizon}-Mo Forecast Target`}
              value={fmtMetricValue(endFc, metric)}
              sublabel={data.forecast.dates[data.forecast.dates.length - 1]}
              accent="teal"
            />
            <KpiCard
              label="12-Mo Backtest MAPE"
              value={data.backtest_mape !== null ? `${data.backtest_mape}%` : "—"}
              sublabel={fcModel === "sarima" ? "SARIMA(1,1,1)(1,1,1,12)" : "Holt-Winters Seasonal"}
              accent="amber"
            />
          </div>

          {/* Figure 5.1: Historical Series + Multi-Step Forecast with 80% & 95% Intervals */}
          <PublicationChart
            figureNumber="Figure 5.1"
            title={`Historical Trajectory & ${horizon}-Month Forecast — ${metricLabel}`}
            subtitle={`${data.model_label} with 80% and 95% prediction intervals.`}
            footnote={`Cohort: ${data.metadata.filter_summary}. 12-month backtest MAPE = ${data.backtest_mape ?? "N/A"}%.`}
            filename={`fig_5_1_forecast_${metric}_${fcModel}`}
            height={400}
            data={[
              {
                x: data.series.dates,
                y: data.series.observed,
                type: "scatter",
                mode: "lines",
                name: "Observed",
                line: { color: ACADEMIC_PALETTE.blue, width: 1.8 },
              },
              {
                x: data.series.dates,
                y: data.series.trend,
                type: "scatter",
                mode: "lines",
                name: "STL Trend",
                line: { color: "#0F172A", width: 2, dash: "dot" },
              },
              {
                x: [...data.forecast.dates, ...[...data.forecast.dates].reverse()],
                y: [...data.forecast.hi95, ...[...data.forecast.lo95].reverse()],
                type: "scatter",
                fill: "toself",
                fillcolor: "rgba(15, 118, 110, 0.12)",
                line: { width: 0 },
                name: "95% Prediction Interval",
                hoverinfo: "skip",
              },
              {
                x: [...data.forecast.dates, ...[...data.forecast.dates].reverse()],
                y: [...data.forecast.hi80, ...[...data.forecast.lo80].reverse()],
                type: "scatter",
                fill: "toself",
                fillcolor: "rgba(15, 118, 110, 0.24)",
                line: { width: 0 },
                name: "80% Prediction Interval",
                hoverinfo: "skip",
              },
              {
                x: data.forecast.dates,
                y: data.forecast.mean,
                type: "scatter",
                mode: "lines+markers",
                name: "Point Forecast",
                line: { color: ACADEMIC_PALETTE.teal, width: 2.5 },
                marker: { size: 4 },
              },
            ]}
            layout={{
              xaxis: { title: "Month Recorded" },
              yaxis: { title: metricLabel, separatethousands: true },
            }}
          />

          {/* Figure 5.2: STL Seasonal & Residual Decomposition + YoY Growth */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 5.2a"
              title="STL Seasonal Component (12-Month Cycle)"
              subtitle="Isolates recurring intra-year real estate seasonality from secular trend."
              filename={`fig_5_2a_stl_seasonal_${metric}`}
              height={320}
              data={[
                {
                  x: data.series.dates.slice(-96),
                  y: data.series.seasonal.slice(-96),
                  type: "scatter",
                  mode: "lines",
                  name: "Seasonal Component",
                  line: { color: ACADEMIC_PALETTE.amber, width: 2 },
                },
              ]}
              layout={{
                showlegend: false,
                xaxis: { title: "Recent 8-Year Window" },
                yaxis: { title: "Seasonal Effect", separatethousands: true },
              }}
            />

            <PublicationChart
              figureNumber="Figure 5.2b"
              title="Year-over-Year Growth (%) & 12-Month Rolling Volatility"
              subtitle="Tracks expansion/contraction cycles and annualized monthly return volatility."
              filename={`fig_5_2b_yoy_volatility_${metric}`}
              height={320}
              data={[
                {
                  x: data.series.dates,
                  y: data.series.yoy_pct,
                  type: "scatter",
                  mode: "lines",
                  name: "YoY Change (%)",
                  line: { color: ACADEMIC_PALETTE.blue, width: 1.8 },
                },
                {
                  x: data.series.dates,
                  y: data.series.rolling_vol_pct,
                  type: "scatter",
                  mode: "lines",
                  name: "12m Ann. Volatility (%)",
                  line: { color: ACADEMIC_PALETTE.crimson, width: 1.5, dash: "dash" },
                },
              ]}
              layout={{
                xaxis: { title: "Month Recorded" },
                yaxis: { title: "Percentage (%)", ticksuffix: "%" },
              }}
            />
          </div>

          {/* Figure 5.3: ACF & PACF Correlograms */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 5.3a"
              title="Autocorrelation Function (ACF)"
              subtitle="Slow decay confirms non-stationarity; spikes at lag 12 & 24 confirm annual seasonality."
              footnote={`95% white-noise significance bands at ±${data.autocorrelation.ci_bound}.`}
              filename={`fig_5_3a_acf_${metric}`}
              height={300}
              data={[
                {
                  x: data.autocorrelation.lags.slice(1),
                  y: data.autocorrelation.acf.slice(1),
                  type: "bar",
                  width: 0.35,
                  marker: { color: ACADEMIC_PALETTE.blue },
                  name: "ACF",
                },
              ]}
              layout={{
                showlegend: false,
                xaxis: { title: "Lag (Months)", dtick: 3 },
                yaxis: { title: "Autocorrelation", range: [-1, 1.05] },
                shapes: [
                  { type: "line", xref: "paper", x0: 0, x1: 1, y0: data.autocorrelation.ci_bound || 0.1, y1: data.autocorrelation.ci_bound || 0.1, line: { color: ACADEMIC_PALETTE.crimson, dash: "dash", width: 1.2 } },
                  { type: "line", xref: "paper", x0: 0, x1: 1, y0: -(data.autocorrelation.ci_bound || 0.1), y1: -(data.autocorrelation.ci_bound || 0.1), line: { color: ACADEMIC_PALETTE.crimson, dash: "dash", width: 1.2 } },
                ],
              }}
            />

            <PublicationChart
              figureNumber="Figure 5.3b"
              title="Partial Autocorrelation Function (PACF)"
              subtitle="Identifies direct autoregressive lag order p and seasonal lag P."
              footnote={`95% white-noise significance bands at ±${data.autocorrelation.ci_bound}.`}
              filename={`fig_5_3b_pacf_${metric}`}
              height={300}
              data={[
                {
                  x: data.autocorrelation.lags.slice(1),
                  y: data.autocorrelation.pacf.slice(1),
                  type: "bar",
                  width: 0.35,
                  marker: { color: ACADEMIC_PALETTE.teal },
                  name: "PACF",
                },
              ]}
              layout={{
                showlegend: false,
                xaxis: { title: "Lag (Months)", dtick: 3 },
                yaxis: { title: "Partial Autocorrelation", range: [-1, 1.05] },
                shapes: [
                  { type: "line", xref: "paper", x0: 0, x1: 1, y0: data.autocorrelation.ci_bound || 0.1, y1: data.autocorrelation.ci_bound || 0.1, line: { color: ACADEMIC_PALETTE.crimson, dash: "dash", width: 1.2 } },
                  { type: "line", xref: "paper", x0: 0, x1: 1, y0: -(data.autocorrelation.ci_bound || 0.1), y1: -(data.autocorrelation.ci_bound || 0.1), line: { color: ACADEMIC_PALETTE.crimson, dash: "dash", width: 1.2 } },
                ],
              }}
            />
          </div>

          {/* Tables: Stationarity Tests + Historical Market Regimes */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <AcademicTable
              tableNumber="Table 5.1"
              title="Formal Unit-Root & Stationarity Tests (ADF & KPSS)"
              filename={`table_5_1_stationarity_${metric}`}
              columns={[
                { key: "test", label: "Test Specification" },
                { key: "statistic", label: "Test Stat", align: "right", format: (v) => fmtNumber(v, 3), rawFormat: (v) => fmtNumber(v, 3) },
                { key: "p_formatted", label: "p-value", align: "right" },
                { key: "conclusion", label: "Inference" },
              ]}
              rows={data.stationarity_tests}
            />

            <AcademicTable
              tableNumber="Table 5.2"
              title="Structural Market Regime Summary (2001–2025)"
              filename={`table_5_2_regimes_${metric}`}
              columns={[
                { key: "regime", label: "Macro Regime" },
                { key: "months", label: "Mos", align: "right" },
                { key: "median", label: "Median", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
                { key: "mean", label: "Mean", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
                { key: "ann_volatility_pct", label: "Ann. Vol.", align: "right", format: (v) => fmtPct(v, 1), rawFormat: (v) => fmtPct(v, 1) },
              ]}
              rows={data.regimes}
            />
          </div>
        </>
      )}
    </div>
  );
};
