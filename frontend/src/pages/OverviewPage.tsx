import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { AcademicTable } from "../components/AcademicTable";
import { KpiCard } from "../components/KpiCard";
import { PublicationChart } from "../components/PublicationChart";
import { useGlobalFilter } from "../context/FilterContext";
import type { OverviewResponse } from "../types/api";
import { ACADEMIC_PALETTE, fmtCurrency, fmtNumber, fmtPct } from "../utils/format";

export const OverviewPage: React.FC = () => {
  const { filter, setSampleMeta } = useGlobalFilter();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getOverview(filter)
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
  }, [filter]);

  if (loading && !data) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Computing robust descriptive statistics across Connecticut sales ledger...
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>
    );
  }
  if (!data) return null;

  const { kpis, annual_trend, property_summary, non_use_breakdown, top_towns, metadata, etl_audit } = data;
  const years = annual_trend.map((d) => d.year);
  const footnote = `Source: CT Office of Policy & Management (2001–2024). Cohort: ${metadata.filter_summary} (n = ${fmtNumber(metadata.active_rows)}).`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl font-bold text-slate-900">
            01. Executive Overview &amp; Data Quality Audit
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Robust central tendency, 24-year structural price trajectory, harmonized property classes, and transparent raw-data audit.
          </p>
        </div>
        {loading && <span className="text-xs text-blue-700">Updating cohort...</span>}
      </div>

      {/* Robust KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Median Sale Price"
          value={fmtCurrency(kpis.median_sale)}
          sublabel={`IQR: ${fmtCurrency(kpis.iqr_sale)}`}
          accent="blue"
        />
        <KpiCard
          label="5% Trimmed Mean"
          value={fmtCurrency(kpis.trimmed_mean_5pct)}
          sublabel={`Raw Mean: ${fmtCurrency(kpis.mean_sale)}`}
          accent="teal"
        />
        <KpiCard
          label="Active Transactions"
          value={fmtNumber(kpis.active_transactions)}
          sublabel={`${kpis.active_towns} municipalities`}
          accent="slate"
        />
        <KpiCard
          label="Total Sales Volume"
          value={fmtCurrency(kpis.total_volume, true)}
          sublabel={`MAD (norm): ${fmtCurrency(kpis.mad_sale)}`}
          accent="blue"
        />
        <KpiCard
          label="Median Sales Ratio"
          value={fmtNumber(kpis.median_sales_ratio, 4)}
          sublabel="CT statutory target ≈ 0.70"
          accent="amber"
        />
        <KpiCard
          label="Foreclosure Share"
          value={fmtPct(kpis.foreclosure_pct, 2)}
          sublabel={filter.arms_length_only ? "Arm's-length filter active" : "Incl. non-use deeds"}
          accent="crimson"
        />
      </div>

      {/* Figure 1.1: 24-Year Price & Volume Trajectory with IQR Band */}
      <PublicationChart
        figureNumber="Figure 1.1"
        title="Historical Real Estate Price Trajectory & Transaction Volume (2001–2024)"
        subtitle="Annual median sale price with interquartile range (Q1–Q3 shaded band) overlaid against transaction volume."
        footnote={footnote}
        filename="fig_1_1_historical_price_volume"
        height={400}
        data={[
          {
            x: years,
            y: annual_trend.map((d) => d.tx_count),
            type: "bar",
            name: "Transactions (Right Axis)",
            yaxis: "y2",
            marker: { color: "rgba(148, 163, 184, 0.30)" },
          },
          {
            x: years,
            y: annual_trend.map((d) => d.q3_sale),
            type: "scatter",
            mode: "lines",
            line: { width: 0 },
            showlegend: false,
            hoverinfo: "skip",
          },
          {
            x: years,
            y: annual_trend.map((d) => d.q1_sale),
            type: "scatter",
            mode: "lines",
            fill: "tonexty",
            fillcolor: "rgba(29, 78, 216, 0.12)",
            line: { width: 0 },
            name: "IQR Band (Q1–Q3)",
          },
          {
            x: years,
            y: annual_trend.map((d) => d.median_sale),
            type: "scatter",
            mode: "lines+markers",
            name: "Median Sale Price",
            line: { color: ACADEMIC_PALETTE.blue, width: 2.5 },
            marker: { size: 5, color: ACADEMIC_PALETTE.blue },
          },
          {
            x: years,
            y: annual_trend.map((d) => d.mean_sale),
            type: "scatter",
            mode: "lines",
            name: "Mean Sale Price",
            line: { color: ACADEMIC_PALETTE.teal, width: 1.8, dash: "dot" },
          },
        ]}
        layout={{
          margin: { r: 64 },
          xaxis: { title: "List Year", dtick: 2 },
          yaxis: { title: "Sale Price (USD)", tickprefix: "$", separatethousands: true },
          yaxis2: {
            title: "Transactions",
            overlaying: "y",
            side: "right",
            showgrid: false,
            separatethousands: true,
          },
          shapes: [
            {
              type: "rect",
              xref: "x",
              yref: "paper",
              x0: 2007.5,
              x1: 2011.5,
              y0: 0,
              y1: 1,
              fillcolor: "rgba(185, 28, 28, 0.05)",
              line: { width: 0 },
            },
            {
              type: "rect",
              xref: "x",
              yref: "paper",
              x0: 2019.8,
              x1: 2022.5,
              y0: 0,
              y1: 1,
              fillcolor: "rgba(15, 118, 110, 0.06)",
              line: { width: 0 },
            },
          ],
          annotations: [
            { x: 2009.5, y: 0.96, yref: "paper", text: "2008 GFC", showarrow: false, font: { size: 10, color: "#991B1B" } },
            { x: 2021.1, y: 0.96, yref: "paper", text: "COVID Boom", showarrow: false, font: { size: 10, color: "#0F766E" } },
          ],
        }}
      />

      {/* Row 2: Top Municipalities + Non-Use Audit */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <PublicationChart
          figureNumber="Figure 1.2"
          title="Top 12 Connecticut Municipalities by Median Sale Price"
          subtitle="Restricted to towns with ≥ 30 transactions in the active cohort."
          footnote={footnote}
          filename="fig_1_2_top_towns_median"
          height={360}
          data={[
            {
              y: [...top_towns].reverse().map((t) => t.town),
              x: [...top_towns].reverse().map((t) => t.median_sale),
              type: "bar",
              orientation: "h",
              name: "Median Sale Price",
              marker: { color: ACADEMIC_PALETTE.blue },
            },
          ]}
          layout={{
            margin: { l: 120 },
            xaxis: { title: "Median Sale Price (USD)", tickprefix: "$", separatethousands: true },
            yaxis: { title: "" },
          }}
        />

        <PublicationChart
          figureNumber="Figure 1.3"
          title="Transaction Validity & Standardized Non-Use Code Audit"
          subtitle="Full-ledger distribution of arm's-length vs non-market transfers (selected year span)."
          footnote="Non-Use Codes harmonized across legacy numeric (e.g., '14') and descriptive ('14 - Foreclosure') schemas."
          filename="fig_1_3_non_use_audit"
          height={360}
          data={[
            {
              y: [...non_use_breakdown].reverse().map((d) => d.category),
              x: [...non_use_breakdown].reverse().map((d) => d.count),
              type: "bar",
              orientation: "h",
              marker: {
                color: [...non_use_breakdown]
                  .reverse()
                  .map((d) => (d.category.startsWith("Valid") ? ACADEMIC_PALETTE.teal : ACADEMIC_PALETTE.slate)),
              },
            },
          ]}
          layout={{
            margin: { l: 175 },
            xaxis: { title: "Number of Recorded Deeds", separatethousands: true },
            yaxis: { title: "" },
          }}
        />
      </div>

      {/* Table 1.1: Harmonized Property Category Summary */}
      <AcademicTable
        tableNumber="Table 1.1"
        title="Summary Statistics by Harmonized Property Category"
        subtitle="Cross-decade unified schema bridging 2001–2005 (unclassified), 2006–2019 (subtype-level), and 2020–2024 (macro-level)."
        footnote={footnote}
        filename="table_1_1_property_categories"
        columns={[
          { key: "category", label: "Property Category" },
          { key: "tx_count", label: "n", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
          { key: "share_pct", label: "Share (%)", align: "right", format: (v) => fmtPct(v, 2), rawFormat: (v) => fmtPct(v, 2) },
          { key: "median_sale", label: "Median Price", align: "right", format: (v) => fmtCurrency(v), rawFormat: (v) => fmtCurrency(v) },
          { key: "mean_sale", label: "Mean Price", align: "right", format: (v) => fmtCurrency(v), rawFormat: (v) => fmtCurrency(v) },
          { key: "iqr_sale", label: "IQR", align: "right", format: (v) => fmtCurrency(v), rawFormat: (v) => fmtCurrency(v) },
          { key: "median_ratio", label: "Median Sales Ratio", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
        ]}
        rows={property_summary}
      />

      {/* Transparent ETL Data Quality Box */}
      {etl_audit && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <p className="font-serif text-sm font-semibold text-slate-900">
            Methodological Data Hygiene &amp; ETL Audit Ledger
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Raw Ledger Size</span>
              <span className="font-mono font-semibold text-slate-800">
                {fmtNumber(etl_audit.total_rows)} rows ({etl_audit.raw_size_mb} MB)
              </span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Parquet Engine</span>
              <span className="font-mono font-semibold text-slate-800">
                {etl_audit.parquet_size_mb} MB ({etl_audit.compression_ratio}× zstd)
              </span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Arm&apos;s-Length Rate</span>
              <span className="font-mono font-semibold text-teal-700">{etl_audit.arms_length_pct}%</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Zero-Price Records</span>
              <span className="font-mono font-semibold text-amber-700">{fmtNumber(etl_audit.zero_sale_rows)}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Date Typos Repaired</span>
              <span className="font-mono font-semibold text-slate-800">{fmtNumber(etl_audit.date_repaired_rows)}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Geocoded Coverage</span>
              <span className="font-mono font-semibold text-slate-800">
                {etl_audit.geocoded_pct}% ({fmtNumber(etl_audit.geocoded_rows)})
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
