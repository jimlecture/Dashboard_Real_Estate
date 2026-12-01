import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { AcademicTable } from "../components/AcademicTable";
import { ApaCallout } from "../components/ApaCallout";
import { PublicationChart } from "../components/PublicationChart";
import { useGlobalFilter } from "../context/FilterContext";
import type { HypothesisResponse, MetricName } from "../types/api";
import { ACADEMIC_PALETTE, fmtMetricValue, fmtNumber, fmtPct } from "../utils/format";

type GroupByMode = "time_regime" | "residential_subtype" | "property_category" | "town";

export const HypothesisPage: React.FC = () => {
  const { filter, meta, setSampleMeta } = useGlobalFilter();
  const [metric, setMetric] = useState<MetricName>("sale_amount");
  const [groupBy, setGroupBy] = useState<GroupByMode>("time_regime");
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [regimeAStart, setRegimeAStart] = useState(2017);
  const [regimeAEnd, setRegimeAEnd] = useState(2019);
  const [regimeBStart, setRegimeBStart] = useState(2020);
  const [regimeBEnd, setRegimeBEnd] = useState(2024);
  const [alpha, setAlpha] = useState(0.05);

  const [data, setData] = useState<HypothesisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reset selected groups when switching grouping mode
  useEffect(() => {
    if (groupBy === "town") {
      setSelectedGroups(["Stamford", "Bridgeport", "West Hartford", "New Haven"]);
    } else if (groupBy === "residential_subtype") {
      setSelectedGroups(["Single Family", "Condo", "Two Family", "Three Family"]);
    } else if (groupBy === "property_category") {
      setSelectedGroups(["Residential", "Commercial", "Vacant Land", "Apartments"]);
    } else {
      setSelectedGroups([]);
    }
  }, [groupBy]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getHypothesis({
        ...filter,
        metric,
        group_by: groupBy,
        selected_groups: selectedGroups,
        regime_a_label: `Regime A (${regimeAStart}–${regimeAEnd})`,
        regime_a_start: regimeAStart,
        regime_a_end: regimeAEnd,
        regime_b_label: `Regime B (${regimeBStart}–${regimeBEnd})`,
        regime_b_start: regimeBStart,
        regime_b_end: regimeBEnd,
        alpha,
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
  }, [filter, metric, groupBy, selectedGroups, regimeAStart, regimeAEnd, regimeBStart, regimeBEnd, alpha]);

  const availableOptions =
    groupBy === "town"
      ? (meta?.towns || []).slice(0, 40).map((t) => t.town)
      : groupBy === "residential_subtype"
      ? (meta?.residential_subtypes || []).map((s) => s.value)
      : groupBy === "property_category"
      ? (meta?.property_categories || []).map((c) => c.value)
      : [];

  const toggleGroup = (g: string) => {
    setSelectedGroups((prev) =>
      prev.includes(g) ? prev.filter((x) => x !== g) : prev.length < 6 ? [...prev, g] : prev
    );
  };

  const metricLabel =
    metric === "sale_amount" ? "Sale Amount (USD)" : metric === "assessed_value" ? "Assessed Value (USD)" : "Sales Ratio";

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-xl font-bold text-slate-900">
          03. Hypothesis Testing &amp; Inferential Group Comparison Workbench
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Automated parametric &amp; non-parametric inference with practical effect sizes (Cohen&apos;s d, Cliff&apos;s δ, η²), Bootstrap 95% CIs, and APA reporting.
        </p>
      </div>

      {/* Workbench Configuration Card */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Dependent Variable:</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as MetricName)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800"
            >
              <option value="sale_amount">Sale Amount ($)</option>
              <option value="assessed_value">Assessed Value ($)</option>
              <option value="sales_ratio">Sales Ratio</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Compare Across:</span>
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800"
            >
              <option value="time_regime">Two Time Regimes (e.g. Pre vs Post-COVID)</option>
              <option value="residential_subtype">Residential Subtypes (Multi-Group)</option>
              <option value="property_category">Property Categories (Multi-Group)</option>
              <option value="town">Selected Connecticut Towns</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Significance α:</span>
            <select
              value={alpha}
              onChange={(e) => setAlpha(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-slate-800"
            >
              <option value={0.01}>0.01 (99% CI)</option>
              <option value={0.05}>0.05 (95% CI)</option>
              <option value={0.1}>0.10 (90% CI)</option>
            </select>
          </label>
        </div>

        {groupBy === "time_regime" ? (
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-blue-700">Regime A:</span>
              <input
                type="number"
                min={2001}
                max={2024}
                value={regimeAStart}
                onChange={(e) => setRegimeAStart(Number(e.target.value))}
                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono"
              />
              <span>to</span>
              <input
                type="number"
                min={2001}
                max={2024}
                value={regimeAEnd}
                onChange={(e) => setRegimeAEnd(Number(e.target.value))}
                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-teal-700">Regime B:</span>
              <input
                type="number"
                min={2001}
                max={2024}
                value={regimeBStart}
                onChange={(e) => setRegimeBStart(Number(e.target.value))}
                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono"
              />
              <span>to</span>
              <input
                type="number"
                min={2001}
                max={2024}
                value={regimeBEnd}
                onChange={(e) => setRegimeBEnd(Number(e.target.value))}
                className="w-16 rounded border border-slate-300 px-2 py-1 font-mono"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRegimeAStart(2017);
                  setRegimeAEnd(2019);
                  setRegimeBStart(2020);
                  setRegimeBEnd(2024);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] hover:bg-slate-100"
              >
                Preset: Pre vs Post-COVID
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegimeAStart(2004);
                  setRegimeAEnd(2006);
                  setRegimeBStart(2008);
                  setRegimeBEnd(2011);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] hover:bg-slate-100"
              >
                Preset: Pre-GFC vs 2008 Crisis
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <p className="mb-1.5 text-[11px] text-slate-500">
              Select 2 to 6 groups to compare ({selectedGroups.length} selected):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {availableOptions.map((g) => {
                const active = selectedGroups.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleGroup(g)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {data?.error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{data.error}</div>
      )}
      {loading && !data && (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Running parametric, non-parametric, bootstrap CI, and effect-size inference...
        </div>
      )}

      {data && !data.error && (
        <>
          <ApaCallout apaReport={data.apa_report} businessTakeaway={data.business_takeaway} />

          {/* Group Comparison Chart: Boxplots + Median Bootstrap CI */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 3.1"
              title={`Group Distribution Comparison — ${metricLabel}`}
              subtitle="Exact interquartile boxes (Q1–Q3), P5–P95 whiskers, medians, and means across compared groups."
              footnote={`Cohort: ${data.metadata.filter_summary}.`}
              filename={`fig_3_1_hypothesis_boxplot_${groupBy}`}
              height={360}
              data={data.groups.map((g, i) => ({
                type: "box",
                name: g.group,
                q1: [g.q1],
                median: [g.median],
                q3: [g.q3],
                lowerfence: [g.p05],
                upperfence: [g.p95],
                mean: [g.mean],
                boxmean: true,
                marker: { color: ACADEMIC_PALETTE.series[i % ACADEMIC_PALETTE.series.length] },
              }))}
              layout={{
                showlegend: false,
                yaxis: { title: metricLabel, separatethousands: true },
              }}
            />

            <PublicationChart
              figureNumber="Figure 3.2"
              title={`Median Point Estimates with Bootstrap ${Math.round((1 - alpha) * 100)}% Confidence Intervals`}
              subtitle="Non-parametric bootstrap CIs (400 resamples) vs parametric mean CIs."
              footnote="Non-overlapping confidence intervals provide visual evidence of statistically distinct medians."
              filename={`fig_3_2_median_ci_${groupBy}`}
              height={360}
              data={[
                {
                  x: data.groups.map((g) => g.group),
                  y: data.groups.map((g) => g.median),
                  error_y: {
                    type: "data",
                    symmetric: false,
                    array: data.groups.map((g) => (g.median_ci_high ?? 0) - (g.median ?? 0)),
                    arrayminus: data.groups.map((g) => (g.median ?? 0) - (g.median_ci_low ?? 0)),
                    color: ACADEMIC_PALETTE.blue,
                    thickness: 2,
                    width: 6,
                  },
                  type: "scatter",
                  mode: "markers",
                  name: "Median (Bootstrap CI)",
                  marker: { size: 10, color: ACADEMIC_PALETTE.blue },
                },
                {
                  x: data.groups.map((g) => g.group),
                  y: data.groups.map((g) => g.mean),
                  type: "scatter",
                  mode: "markers",
                  name: "Arithmetic Mean",
                  marker: { size: 8, symbol: "diamond-open", color: ACADEMIC_PALETTE.teal, line: { width: 2 } },
                },
              ]}
              layout={{
                yaxis: { title: metricLabel, separatethousands: true },
              }}
            />
          </div>

          {/* Hypothesis Test Results Table */}
          <AcademicTable
            tableNumber="Table 3.1"
            title="Formal Hypothesis Test Results & Practical Effect Sizes"
            subtitle="Both parametric and distribution-free tests are reported; interpret effect sizes alongside p-values in large-N samples."
            footnote={`Significance level α = ${alpha}. Effect size benchmarks: Cohen's d (0.2/0.5/0.8), Cliff's δ (0.147/0.33/0.474), η² (0.01/0.06/0.14).`}
            filename={`table_3_1_hypothesis_tests_${groupBy}`}
            columns={[
              { key: "family", label: "Family" },
              { key: "test_name", label: "Statistical Test" },
              { key: "statistic", label: "Statistic", align: "right", format: (v) => fmtNumber(v, 3), rawFormat: (v) => fmtNumber(v, 3) },
              { key: "df", label: "df", align: "right", format: (v) => (v === null ? "—" : String(v)), rawFormat: (v) => (v === null ? "—" : String(v)) },
              { key: "p_formatted", label: "p-value", align: "right" },
              { key: "effect_size_name", label: "Effect Metric" },
              { key: "effect_size", label: "Effect Size", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
              {
                key: "effect_magnitude",
                label: "Magnitude",
                align: "center",
                format: (v) => (
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">{v}</span>
                ),
              },
            ]}
            rows={data.tests}
          />

          {/* Group Descriptive Table */}
          <AcademicTable
            tableNumber="Table 3.2"
            title="Group-Level Descriptive Statistics & Confidence Intervals"
            filename={`table_3_2_group_descriptives_${groupBy}`}
            columns={[
              { key: "group", label: "Group" },
              { key: "n", label: "n", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
              { key: "median", label: "Median", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
              {
                key: "median_ci_low",
                label: "Median 95% CI",
                align: "right",
                format: (_, r) => `[${fmtMetricValue(r.median_ci_low, metric)}, ${fmtMetricValue(r.median_ci_high, metric)}]`,
                rawFormat: (_, r) => `[${r.median_ci_low}, ${r.median_ci_high}]`,
              },
              { key: "iqr", label: "IQR", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
              { key: "mean", label: "Mean", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
              { key: "std", label: "SD", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
            ]}
            rows={data.groups}
          />

          {/* Pairwise Post-hoc Table (when > 2 groups) */}
          {data.pairwise.length > 0 && (
            <AcademicTable
              tableNumber="Table 3.3"
              title="Post-Hoc Pairwise Comparisons (Bonferroni-Adjusted Mann-Whitney U)"
              subtitle="Controls family-wise error rate across all pairwise group contrasts."
              filename={`table_3_3_posthoc_${groupBy}`}
              columns={[
                { key: "group_a", label: "Group A" },
                { key: "group_b", label: "Group B" },
                { key: "median_diff", label: "Median Diff (A − B)", align: "right", format: (v) => fmtMetricValue(v, metric), rawFormat: (v) => fmtNumber(v, 2) },
                { key: "p_formatted", label: "Adj. p (Bonf.)", align: "right" },
                { key: "cliffs_delta", label: "Cliff's δ", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
                { key: "effect_magnitude", label: "Effect Size", align: "center" },
              ]}
              rows={data.pairwise}
            />
          )}

          {/* Optional Chi-Square Foreclosure Independence Table */}
          {data.chi_square_foreclosure && (
            <AcademicTable
              tableNumber="Table 3.4"
              title={data.chi_square_foreclosure.test_name}
              subtitle={`χ²(${data.chi_square_foreclosure.df}) = ${fmtNumber(data.chi_square_foreclosure.statistic, 2)}, ${data.chi_square_foreclosure.p_formatted}, Cramér's V = ${fmtNumber(data.chi_square_foreclosure.cramers_v, 4)}.`}
              filename={`table_3_4_chisquare_foreclosure_${groupBy}`}
              columns={[
                { key: "group", label: "Group" },
                { key: "foreclosed", label: "Foreclosure Deeds", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
                { key: "non_foreclosed", label: "Other Deeds", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
                { key: "foreclosure_rate_pct", label: "Foreclosure Rate", align: "right", format: (v) => fmtPct(v, 2), rawFormat: (v) => fmtPct(v, 2) },
              ]}
              rows={data.chi_square_foreclosure.contingency}
            />
          )}
        </>
      )}
    </div>
  );
};
