import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { AcademicTable } from "../components/AcademicTable";
import { ApaCallout } from "../components/ApaCallout";
import { KpiCard } from "../components/KpiCard";
import { PublicationChart } from "../components/PublicationChart";
import { useGlobalFilter } from "../context/FilterContext";
import type { RegressionResponse } from "../types/api";
import { ACADEMIC_PALETTE, fmtNumber } from "../utils/format";

type ModelType = "log_log" | "ols" | "huber" | "quantile";
type CorrKind = "pearson" | "spearman" | "kendall";

export const RegressionPage: React.FC = () => {
  const { filter, setSampleMeta } = useGlobalFilter();
  const [modelType, setModelType] = useState<ModelType>("log_log");
  const [includeYear, setIncludeYear] = useState(true);
  const [includeProp, setIncludeProp] = useState(true);
  const [corrKind, setCorrKind] = useState<CorrKind>("spearman");

  const [data, setData] = useState<RegressionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getRegression({
        ...filter,
        model_type: modelType,
        include_year_control: includeYear,
        include_property_controls: includeProp,
        sample_limit: 40000,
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
  }, [filter, modelType, includeYear, includeProp]);

  // Build 4x4 correlation matrix for heatmap
  const corrLabels = ["Assessed Value", "Sale Amount", "Sales Ratio", "List Year"];
  const corrZ = corrLabels.map((rowVar) =>
    corrLabels.map((colVar) => {
      const cell = data?.correlation_matrix.find((c) => c.var_x === rowVar && c.var_y === colVar);
      return cell ? cell[corrKind] : null;
    })
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold text-slate-900">
            04. Correlation &amp; Regression Modeling Studio
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Rank &amp; linear correlation matrices, OLS / Log-Log elasticity / Huber Robust / Quantile regression, and 4-panel residual diagnostics.
          </p>
        </div>

        {/* Regression Controls */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Estimator:</span>
            <select
              value={modelType}
              onChange={(e) => setModelType(e.target.value as ModelType)}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-800"
            >
              <option value="log_log">Log-Log OLS (Elasticity)</option>
              <option value="ols">Linear OLS</option>
              <option value="huber">Huber Robust (RLM)</option>
              <option value="quantile">Quantile Regression (P10–P90)</option>
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={includeYear}
              onChange={(e) => setIncludeYear(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            <span>Year Trend Control</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={includeProp}
              onChange={(e) => setIncludeProp(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            <span>Property Category Controls</span>
          </label>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {data?.error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{data.error}</div>
      )}
      {loading && !data && (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Fitting regression estimator and computing residual diagnostics...
        </div>
      )}

      {data && !data.error && (
        <>
          <ApaCallout apaReport={data.apa_report} businessTakeaway={data.business_takeaway} />

          {/* Fit Summary KPIs */}
          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
            <KpiCard
              label={modelType === "quantile" ? "Pseudo-R² (P50)" : "R-Squared (R²)"}
              value={fmtNumber(data.fit_summary.r_squared, 4)}
              sublabel={data.fit_summary.adj_r_squared !== null ? `Adj. R²: ${fmtNumber(data.fit_summary.adj_r_squared, 4)}` : "Robust fit"}
              accent="blue"
            />
            <KpiCard
              label="RMSE"
              value={fmtNumber(data.fit_summary.rmse, modelType === "log_log" ? 4 : 0)}
              sublabel={`MAE: ${fmtNumber(data.fit_summary.mae, modelType === "log_log" ? 4 : 0)}`}
              accent="teal"
            />
            <KpiCard
              label="Modeled Sample"
              value={fmtNumber(data.n_modeled)}
              sublabel="Deterministic hash sample"
              accent="slate"
            />
            <KpiCard
              label="F-Statistic"
              value={data.fit_summary.f_statistic !== null ? fmtNumber(data.fit_summary.f_statistic, 1) : "—"}
              sublabel={data.fit_summary.f_p_formatted}
              accent="blue"
            />
            <KpiCard
              label="Breusch-Pagan LM"
              value={data.fit_summary.breusch_pagan_lm !== null ? fmtNumber(data.fit_summary.breusch_pagan_lm, 2) : "—"}
              sublabel={`Heteroscedasticity: ${data.fit_summary.breusch_pagan_p_formatted}`}
              accent="amber"
            />
            <KpiCard
              label="AIC"
              value={data.fit_summary.aic !== null ? fmtNumber(data.fit_summary.aic, 0) : "—"}
              sublabel="Model parsimony index"
              accent="slate"
            />
          </div>

          {/* Row 1: Scatter + Fitted Curve AND Correlation Matrix Heatmap */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 4.1"
              title={`Bivariate Relationship & Fitted Regression — ${data.y_label} vs. ${data.x_label}`}
              subtitle={`Stratified scatter sample (2,500 plotted points from n = ${fmtNumber(data.n_modeled)} modeled observations).`}
              footnote={`Estimator: ${modelType.toUpperCase()}. Cohort: ${data.metadata.filter_summary}.`}
              filename={`fig_4_1_regression_scatter_${modelType}`}
              height={370}
              data={[
                {
                  x: data.scatter.x,
                  y: data.scatter.y,
                  type: "scattergl",
                  mode: "markers",
                  name: "Observed Sales",
                  marker: { color: "rgba(29, 78, 216, 0.25)", size: 4 },
                },
                {
                  x: data.scatter.line_x,
                  y: data.scatter.line_y,
                  type: "scatter",
                  mode: "lines",
                  name: "Fitted Trend",
                  line: { color: ACADEMIC_PALETTE.crimson, width: 2.5 },
                },
              ]}
              layout={{
                xaxis: { title: data.x_label, separatethousands: true },
                yaxis: { title: data.y_label, separatethousands: true },
              }}
            />

            <div className="space-y-2">
              <div className="flex items-center justify-end gap-1.5 text-xs">
                <span className="text-slate-500">Correlation Method:</span>
                {(["pearson", "spearman", "kendall"] as CorrKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCorrKind(k)}
                    className={`rounded px-2 py-0.5 font-medium capitalize ${
                      corrKind === k
                        ? "bg-slate-900 text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <PublicationChart
                figureNumber="Figure 4.2"
                title={`Correlation Matrix (${corrKind.charAt(0).toUpperCase() + corrKind.slice(1)})`}
                subtitle="Spearman & Kendall rank correlations are robust to monotonic nonlinearity and heavy tails."
                footnote={`Computed on modeled sample (n = ${fmtNumber(data.n_modeled)}).`}
                filename={`fig_4_2_correlation_${corrKind}`}
                height={340}
                data={[
                  {
                    z: corrZ,
                    x: corrLabels,
                    y: corrLabels,
                    type: "heatmap",
                    zmin: -1,
                    zmax: 1,
                    colorscale: [
                      [0, "#B91C1C"],
                      [0.5, "#F8FAFC"],
                      [1, "#1D4ED8"],
                    ],
                    text: corrZ.map((row) => row.map((v) => (v !== null ? v.toFixed(3) : ""))),
                    texttemplate: "%{text}",
                    textfont: { size: 12, color: "#0F172A" },
                    hovertemplate: "%{y} vs %{x}: %{z:.4f}<extra></extra>",
                  } as any,
                ]}
                layout={{
                  margin: { l: 110, b: 56, t: 16, r: 24 },
                  yaxis: { autorange: "reversed" },
                }}
              />
            </div>
          </div>

          {/* Quantile Slope Profile (only when modelType === "quantile") */}
          {data.quantile_slopes.length > 0 && (
            <PublicationChart
              figureNumber="Figure 4.3"
              title="Quantile Regression Slope Heterogeneity (P10 to P90)"
              subtitle="Assessed-value coefficient β(τ) with 95% confidence bands across price distribution quantiles."
              footnote="Varying slopes across quantiles indicate structural differences between lower-tier and luxury market segments."
              filename="fig_4_3_quantile_slopes"
              height={320}
              data={[
                {
                  x: data.quantile_slopes.map((q) => q.quantile),
                  y: data.quantile_slopes.map((q) => q.slope),
                  error_y: {
                    type: "data",
                    symmetric: false,
                    array: data.quantile_slopes.map((q) => (q.ci_high ?? 0) - (q.slope ?? 0)),
                    arrayminus: data.quantile_slopes.map((q) => (q.slope ?? 0) - (q.ci_low ?? 0)),
                    color: ACADEMIC_PALETTE.teal,
                    thickness: 2,
                    width: 6,
                  },
                  type: "scatter",
                  mode: "lines+markers",
                  name: "Quantile Slope β(τ)",
                  line: { color: ACADEMIC_PALETTE.teal, width: 2.2 },
                  marker: { size: 8 },
                },
              ]}
              layout={{
                xaxis: { title: "Conditional Sale Price Quantile (τ)" },
                yaxis: { title: "Estimated Slope β(τ)" },
              }}
            />
          )}

          {/* Regression Coefficient Table */}
          <AcademicTable
            tableNumber="Table 4.1"
            title={`Regression Parameter Estimates (${modelType.toUpperCase()})`}
            subtitle={`Dependent variable: ${data.y_label}. Standard errors, test statistics, exact p-values, and 95% confidence intervals.`}
            footnote={`n = ${fmtNumber(data.n_modeled)}, R² = ${fmtNumber(data.fit_summary.r_squared, 4)}, RMSE = ${fmtNumber(data.fit_summary.rmse, 4)}.`}
            filename={`table_4_1_regression_coefs_${modelType}`}
            columns={[
              { key: "term", label: "Predictor Term" },
              { key: "coef", label: "Estimate (β)", align: "right", format: (v) => fmtNumber(v, 5), rawFormat: (v) => fmtNumber(v, 5) },
              { key: "std_err", label: "Std. Error", align: "right", format: (v) => fmtNumber(v, 5), rawFormat: (v) => fmtNumber(v, 5) },
              { key: "t_or_z", label: "t / z-stat", align: "right", format: (v) => fmtNumber(v, 3), rawFormat: (v) => fmtNumber(v, 3) },
              { key: "p_formatted", label: "p-value", align: "right" },
              {
                key: "ci_low",
                label: "95% CI",
                align: "right",
                format: (_, r) => `[${fmtNumber(r.ci_low, 4)}, ${fmtNumber(r.ci_high, 4)}]`,
                rawFormat: (_, r) => `[${r.ci_low}, ${r.ci_high}]`,
              },
            ]}
            rows={data.coefficients}
          />

          {/* Regression Diagnostics: Residuals vs Fitted + Q-Q of Standardized Residuals */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 4.4a"
              title="Regression Diagnostics — Residuals vs. Fitted Values"
              subtitle="Inspects linearity and homoscedasticity (funnel shapes indicate heteroscedasticity)."
              footnote={`Breusch-Pagan test: LM = ${data.fit_summary.breusch_pagan_lm ?? "N/A"}, ${data.fit_summary.breusch_pagan_p_formatted}.`}
              filename={`fig_4_4a_residuals_fitted_${modelType}`}
              height={330}
              data={[
                {
                  x: data.diagnostics.fitted,
                  y: data.diagnostics.residuals,
                  type: "scattergl",
                  mode: "markers",
                  name: "Residuals",
                  marker: { color: "rgba(15, 118, 110, 0.30)", size: 4 },
                },
              ]}
              layout={{
                showlegend: false,
                xaxis: { title: "Fitted Values (ŷ)", separatethousands: true },
                yaxis: { title: "Residuals (e = y − ŷ)", separatethousands: true },
                shapes: [
                  {
                    type: "line",
                    xref: "paper",
                    x0: 0,
                    x1: 1,
                    y0: 0,
                    y1: 0,
                    line: { color: ACADEMIC_PALETTE.crimson, width: 1.5, dash: "dash" },
                  },
                ],
              }}
            />

            <PublicationChart
              figureNumber="Figure 4.4b"
              title="Regression Diagnostics — Normal Q-Q of Standardized Residuals"
              subtitle="Evaluates Gaussian error assumption; heavy tails justify Huber Robust or Quantile estimators."
              footnote={`Estimator: ${modelType.toUpperCase()}.`}
              filename={`fig_4_4b_residuals_qq_${modelType}`}
              height={330}
              data={[
                {
                  x: data.diagnostics.qq_theoretical,
                  y: data.diagnostics.qq_sample,
                  type: "scatter",
                  mode: "markers",
                  name: "Standardized Residuals",
                  marker: { color: ACADEMIC_PALETTE.blue, size: 5 },
                },
                {
                  x: [-2.6, 2.6],
                  y: [-2.6, 2.6],
                  type: "scatter",
                  mode: "lines",
                  name: "45° Normal Reference",
                  line: { color: ACADEMIC_PALETTE.crimson, width: 1.6, dash: "dash" },
                },
              ]}
              layout={{
                xaxis: { title: "Theoretical Quantiles N(0,1)" },
                yaxis: { title: "Observed Standardized Residual Quantiles" },
              }}
            />
          </div>
        </>
      )}
    </div>
  );
};
