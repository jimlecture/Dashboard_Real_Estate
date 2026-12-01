import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { AcademicTable } from "../components/AcademicTable";
import { ApaCallout } from "../components/ApaCallout";
import { PublicationChart } from "../components/PublicationChart";
import { useGlobalFilter } from "../context/FilterContext";
import type { DistributionResponse, MetricName } from "../types/api";
import { ACADEMIC_PALETTE, fmtMetricValue, fmtNumber, fmtPct } from "../utils/format";

export const DistributionPage: React.FC = () => {
  const { filter, setSampleMeta } = useGlobalFilter();
  const [metric, setMetric] = useState<MetricName>("sale_amount");
  const [logScale, setLogScale] = useState<boolean>(false);
  const [bins, setBins] = useState<number>(45);
  const [data, setData] = useState<DistributionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDistribution({ ...filter, metric, bins, log_scale: logScale })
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
  }, [filter, metric, bins, logScale]);

  const metricLabel =
    metric === "sale_amount" ? "Sale Amount (USD)" : metric === "assessed_value" ? "Assessed Value (USD)" : "Sales Ratio";
  const xAxisTitle = logScale ? `log10(${metricLabel})` : metricLabel;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold text-slate-900">
            02. Distribution Diagnostics &amp; Outlier Sensitivity Lab
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Density estimation (KDE), raw vs. log-transformed Q-Q plots, formal normality tests, and before/after outlier sensitivity.
          </p>
        </div>

        {/* Module Controls */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Variable:</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as MetricName)}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-800"
            >
              <option value="sale_amount">Sale Amount ($)</option>
              <option value="assessed_value">Assessed Value ($)</option>
              <option value="sales_ratio">Sales Ratio (Assessed / Sale)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Scale:</span>
            <select
              value={logScale ? "log10" : "linear"}
              onChange={(e) => setLogScale(e.target.value === "log10")}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-800"
            >
              <option value="linear">Linear Scale</option>
              <option value="log10">Log10 Transformed</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">Bins:</span>
            <input
              type="range"
              min={20}
              max={80}
              step={5}
              value={bins}
              onChange={(e) => setBins(Number(e.target.value))}
              className="w-20 accent-blue-700"
            />
            <span className="font-mono text-slate-700">{bins}</span>
          </label>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {loading && !data && (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Computing empirical density, KDE, Q-Q quantiles, and normality tests...
        </div>
      )}

      {data && (
        <>
          <ApaCallout apaReport={data.apa_summary} />

          {/* Histogram + KDE */}
          <PublicationChart
            figureNumber="Figure 2.1"
            title={`Empirical Density & Gaussian KDE — ${xAxisTitle}`}
            subtitle={`Active cohort after ${filter.outlier_method} trimming (n = ${fmtNumber(data.metadata.active_rows)}).`}
            footnote={`Source: CT OPM (2001–2024). ${data.metadata.filter_summary}.`}
            filename={`fig_2_1_density_${metric}_${logScale ? "log10" : "linear"}`}
            height={380}
            data={[
              {
                x: data.histogram.bin_centers,
                y: data.histogram.densities,
                type: "bar",
                name: "Empirical Density",
                marker: { color: "rgba(29, 78, 216, 0.28)", line: { color: ACADEMIC_PALETTE.blue, width: 0.6 } },
              },
              {
                x: data.histogram.kde_x,
                y: data.histogram.kde_y,
                type: "scatter",
                mode: "lines",
                name: "Gaussian KDE",
                line: { color: ACADEMIC_PALETTE.crimson, width: 2.4 },
              },
            ]}
            layout={{
              bargap: 0.04,
              xaxis: { title: xAxisTitle, separatethousands: true },
              yaxis: { title: "Probability Density" },
            }}
          />

          {/* Side-by-Side Q-Q Plots: Raw vs Log10 */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 2.2a"
              title={`Normal Q-Q Plot — Linear ${metricLabel}`}
              subtitle={`Linear Q-Q fit R² = ${data.qq_raw.r_squared ?? "N/A"} (deviation from diagonal indicates non-normality).`}
              footnote={`Cohort: ${data.metadata.filter_summary}.`}
              filename={`fig_2_2a_qq_linear_${metric}`}
              height={340}
              data={[
                {
                  x: data.qq_raw.theoretical,
                  y: data.qq_raw.sample,
                  type: "scatter",
                  mode: "markers",
                  name: "Sample Quantiles",
                  marker: { color: ACADEMIC_PALETTE.blue, size: 5, opacity: 0.8 },
                },
                {
                  x: data.qq_raw.theoretical,
                  y: data.qq_raw.theoretical.map(
                    (z) => (data.qq_raw.intercept || 0) + (data.qq_raw.slope || 0) * z
                  ),
                  type: "scatter",
                  mode: "lines",
                  name: "Normal Reference",
                  line: { color: ACADEMIC_PALETTE.crimson, width: 1.8, dash: "dash" },
                },
              ]}
              layout={{
                xaxis: { title: "Theoretical Standard Normal Quantiles (z)" },
                yaxis: { title: `Observed ${metricLabel}`, separatethousands: true },
              }}
            />

            <PublicationChart
              figureNumber="Figure 2.2b"
              title={`Normal Q-Q Plot — log10(${metricLabel})`}
              subtitle={`Log-transformed Q-Q fit R² = ${data.qq_log.r_squared ?? "N/A"} (assessing log-normal parametric assumption).`}
              footnote={`Cohort: ${data.metadata.filter_summary}.`}
              filename={`fig_2_2b_qq_log10_${metric}`}
              height={340}
              data={[
                {
                  x: data.qq_log.theoretical,
                  y: data.qq_log.sample,
                  type: "scatter",
                  mode: "markers",
                  name: "Log10 Sample Quantiles",
                  marker: { color: ACADEMIC_PALETTE.teal, size: 5, opacity: 0.8 },
                },
                {
                  x: data.qq_log.theoretical,
                  y: data.qq_log.theoretical.map(
                    (z) => (data.qq_log.intercept || 0) + (data.qq_log.slope || 0) * z
                  ),
                  type: "scatter",
                  mode: "lines",
                  name: "Normal Reference",
                  line: { color: ACADEMIC_PALETTE.crimson, width: 1.8, dash: "dash" },
                },
              ]}
              layout={{
                xaxis: { title: "Theoretical Standard Normal Quantiles (z)" },
                yaxis: { title: `Observed log10(${metricLabel})` },
              }}
            />
          </div>

          {/* Boxplot Comparison across Residential Subtypes */}
          <PublicationChart
            figureNumber="Figure 2.3"
            title={`Quantile Distribution by Property Subtype — ${metricLabel}`}
            subtitle="Pre-computed exact box summaries (P5–P95 whiskers, Q1–Q3 box, median line, and mean marker)."
            footnote={`Cohort: ${data.metadata.filter_summary}.`}
            filename={`fig_2_3_subtype_boxplots_${metric}`}
            height={360}
            data={data.group_boxplots.map((g, i) => ({
              type: "box",
              name: g.group,
              q1: [g.q1],
              median: [g.median],
              q3: [g.q3],
              lowerfence: [g.p05],
              upperfence: [g.p95],
              mean: [g.mean],
              marker: { color: ACADEMIC_PALETTE.series[i % ACADEMIC_PALETTE.series.length] },
              boxmean: true,
            }))}
            layout={{
              showlegend: false,
              xaxis: { title: "Harmonized Property Subtype" },
              yaxis: { title: metricLabel, separatethousands: true },
            }}
          />

          {/* Tables: Before vs After + Outlier Diagnostics + Normality */}
          <AcademicTable
            tableNumber="Table 2.1"
            title="Before vs. After Outlier Trimming & Log-Transformation Moments"
            subtitle="Demonstrates sensitivity of classical mean/SD versus robust median/IQR/MAD."
            footnote={`Active outlier method: ${filter.outlier_method}.`}
            filename={`table_2_1_moments_${metric}`}
            columns={[
              { key: "dataset", label: "Specification" },
              { key: "n", label: "n", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
              { key: "mean", label: "Mean", align: "right", format: (v, r) => (String(r.dataset).startsWith("Log") ? fmtNumber(v, 4) : fmtMetricValue(v, metric)), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "trimmed_mean_5pct", label: "5% Trim Mean", align: "right", format: (v, r) => (String(r.dataset).startsWith("Log") ? fmtNumber(v, 4) : fmtMetricValue(v, metric)), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "median", label: "Median", align: "right", format: (v, r) => (String(r.dataset).startsWith("Log") ? fmtNumber(v, 4) : fmtMetricValue(v, metric)), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "std", label: "SD", align: "right", format: (v, r) => (String(r.dataset).startsWith("Log") ? fmtNumber(v, 4) : fmtMetricValue(v, metric)), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "iqr", label: "IQR", align: "right", format: (v, r) => (String(r.dataset).startsWith("Log") ? fmtNumber(v, 4) : fmtMetricValue(v, metric)), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "skewness", label: "Skewness", align: "right", format: (v) => fmtNumber(v, 3), rawFormat: (v) => fmtNumber(v, 3) },
              { key: "kurtosis_excess", label: "Excess Kurt.", align: "right", format: (v) => fmtNumber(v, 3), rawFormat: (v) => fmtNumber(v, 3) },
            ]}
            rows={data.comparison_table}
          />

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <AcademicTable
              tableNumber="Table 2.2"
              title="Outlier Detection Threshold Comparison (on Raw Cohort)"
              subtitle="Compares classical IQR fences, percentile trimming, and MAD-based Modified Z-Score."
              filename={`table_2_2_outlier_fences_${metric}`}
              columns={[
                { key: "method", label: "Detection Rule" },
                { key: "lower_bound", label: "Lower Fence", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 4) },
                { key: "upper_bound", label: "Upper Fence", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 4) },
                { key: "flagged_count", label: "Flagged n", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
                { key: "flagged_pct", label: "Flagged (%)", align: "right", format: (v) => fmtPct(v, 2), rawFormat: (v) => fmtPct(v, 2) },
              ]}
              rows={data.outlier_diagnostics}
            />

            <AcademicTable
              tableNumber="Table 2.3"
              title="Formal Normality Tests (Linear vs. Log10)"
              subtitle="Note: In large samples (n > 5,000), trivial tail departures yield p < .001; inspect Q-Q R² alongside p-values."
              filename={`table_2_3_normality_${metric}`}
              columns={[
                { key: "scale", label: "Scale" },
                { key: "test", label: "Test" },
                { key: "statistic", label: "Statistic", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
                { key: "p_formatted", label: "Decision / p", align: "right" },
              ]}
              rows={[
                ...data.normality_raw.map((r) => ({ scale: "Linear", ...r })),
                ...data.normality_log.map((r) => ({ scale: "Log10", ...r })),
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
};
