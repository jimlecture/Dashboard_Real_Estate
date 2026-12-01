import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { AcademicTable } from "../components/AcademicTable";
import { ApaCallout } from "../components/ApaCallout";
import { KpiCard } from "../components/KpiCard";
import { PublicationChart } from "../components/PublicationChart";
import { useGlobalFilter } from "../context/FilterContext";
import type { EquityClusteringResponse } from "../types/api";
import { ACADEMIC_PALETTE, fmtCurrency, fmtNumber, fmtPct } from "../utils/format";

export const EquityClusteringPage: React.FC = () => {
  const { filter, setSampleMeta } = useGlobalFilter();
  const [minSales, setMinSales] = useState(100);
  const [nClusters, setNClusters] = useState(4);
  const [method, setMethod] = useState<"kmeans" | "hierarchical">("kmeans");

  const [data, setData] = useState<EquityClusteringResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getEquityClustering({
        ...filter,
        min_town_sales: minSales,
        n_clusters: nClusters,
        clustering_method: method,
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
  }, [filter, minSales, nClusters, method]);

  const uniqueClusters = data
    ? Array.from(new Set(data.towns.map((t) => t.cluster_id))).sort((a, b) => a - b)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold text-slate-900">
            06. IAAO Property Tax Assessment Equity &amp; Municipal Clustering
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            International Association of Assessing Officers (IAAO) ratio study (COD, PRD, PRB), multivariate PCA town clustering, and spatial map.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Min Sales / Town:</span>
            <select
              value={minSales}
              onChange={(e) => setMinSales(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-mono"
            >
              <option value={30}>30</option>
              <option value={100}>100</option>
              <option value={300}>300</option>
              <option value={500}>500</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Algorithm:</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as "kmeans" | "hierarchical")}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-medium"
            >
              <option value="kmeans">K-Means</option>
              <option value="hierarchical">Hierarchical (Ward)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">Clusters (k):</span>
            <select
              value={nClusters}
              onChange={(e) => setNClusters(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 font-mono"
            >
              {[2, 3, 4, 5, 6].map((k) => (
                <option key={k} value={k}>
                  k = {k}
                </option>
              ))}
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
          Computing IAAO COD/PRD/PRB ratio metrics and PCA municipal clusters...
        </div>
      )}

      {data && !data.error && (
        <>
          <ApaCallout apaReport={data.apa_report} businessTakeaway={data.business_takeaway} />

          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
            <KpiCard
              label="Towns Evaluated"
              value={fmtNumber(data.summary.towns_evaluated)}
              sublabel={`Threshold: n ≥ ${minSales}`}
              accent="slate"
            />
            <KpiCard
              label="Statewide Median COD"
              value={fmtNumber(data.summary.median_cod, 2)}
              sublabel="IAAO target: ≤ 15.0"
              accent={(data.summary.median_cod ?? 99) <= 15 ? "teal" : "amber"}
            />
            <KpiCard
              label="Statewide Median PRD"
              value={fmtNumber(data.summary.median_prd, 4)}
              sublabel="IAAO target: 0.98–1.03"
              accent={(data.summary.median_prd ?? 2) <= 1.03 ? "teal" : "crimson"}
            />
            <KpiCard
              label="IAAO Compliant Towns"
              value={`${data.summary.iaao_compliant_towns} (${data.summary.iaao_compliant_pct}%)`}
              sublabel="Pass COD, PRD & PRB"
              accent="blue"
            />
            <KpiCard
              label="Regressive Towns"
              value={fmtNumber(data.summary.regressive_towns)}
              sublabel="PRD > 1.03 (vertical bias)"
              accent="crimson"
            />
            <KpiCard
              label="Cluster Silhouette"
              value={fmtNumber(data.summary.silhouette_score, 3)}
              sublabel={`PC1+PC2: ${(data.summary.pca_variance_explained[0] + data.summary.pca_variance_explained[1]).toFixed(1)}% var`}
              accent="blue"
            />
          </div>

          {/* Row 1: IAAO Equity Quadrant (COD vs PRD) + PCA Municipal Clustering Biplot */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <PublicationChart
              figureNumber="Figure 6.1"
              title="IAAO Assessment Equity Quadrant — Horizontal (COD) vs. Vertical (PRD)"
              subtitle="Shaded green box denotes IAAO compliance zone (COD ≤ 15 and 0.98 ≤ PRD ≤ 1.03)."
              footnote="PRD > 1.03 indicates vertical regressivity (lower-priced homes assessed proportionally higher than luxury homes)."
              filename="fig_6_1_iaao_cod_prd_quadrant"
              height={390}
              data={uniqueClusters.map((cid, idx) => {
                const sub = data.towns.filter((t) => t.cluster_id === cid);
                return {
                  x: sub.map((t) => t.cod),
                  y: sub.map((t) => t.prd),
                  text: sub.map(
                    (t) =>
                      `${t.town}<br>COD: ${t.cod} | PRD: ${t.prd} | PRB: ${t.prb ?? "N/A"}<br>Median: ${fmtCurrency(t.median_sale)}`
                  ),
                  type: "scatter",
                  mode: "markers",
                  name: sub[0]?.cluster_label || `Cluster ${cid}`,
                  marker: {
                    size: sub.map((t) => Math.max(6, Math.min(18, Math.sqrt(t.tx_count) / 6))),
                    color: ACADEMIC_PALETTE.series[idx % ACADEMIC_PALETTE.series.length],
                    opacity: 0.82,
                    line: { color: "#FFFFFF", width: 0.8 },
                  },
                  hovertemplate: "%{text}<extra></extra>",
                };
              })}
              layout={{
                xaxis: { title: "Coefficient of Dispersion (COD, lower = more uniform)" },
                yaxis: { title: "Price-Related Differential (PRD, 1.00 = neutral)" },
                shapes: [
                  {
                    type: "rect",
                    xref: "x",
                    yref: "y",
                    x0: 0,
                    x1: 15,
                    y0: 0.98,
                    y1: 1.03,
                    fillcolor: "rgba(5, 150, 105, 0.12)",
                    line: { color: "#059669", width: 1.5, dash: "dot" },
                  },
                ],
                annotations: [
                  {
                    x: 7.5,
                    y: 0.985,
                    text: "IAAO Target Zone",
                    showarrow: false,
                    font: { size: 10, color: "#065F46" },
                  },
                ],
              }}
            />

            <PublicationChart
              figureNumber="Figure 6.2"
              title="Multivariate Municipal Segmentation — PCA Biplot"
              subtitle={`Standardized 5-feature clustering (${method}, k = ${nClusters}). PC1 (${data.summary.pca_variance_explained[0]}%) vs PC2 (${data.summary.pca_variance_explained[1]}%).`}
              footnote="Arrows represent feature loadings (Log Median Price, Price Growth, Dispersion, COD, PRD)."
              filename={`fig_6_2_pca_town_clusters_${method}`}
              height={390}
              data={[
                ...uniqueClusters.map((cid, idx) => {
                  const sub = data.towns.filter((t) => t.cluster_id === cid);
                  return {
                    x: sub.map((t) => t.pc1),
                    y: sub.map((t) => t.pc2),
                    text: sub.map((t) => `${t.town} (${fmtCurrency(t.median_sale)})`),
                    type: "scatter" as const,
                    mode: "markers" as const,
                    name: sub[0]?.cluster_label || `Cluster ${cid}`,
                    marker: {
                      size: 8,
                      color: ACADEMIC_PALETTE.series[idx % ACADEMIC_PALETTE.series.length],
                      opacity: 0.85,
                    },
                    hovertemplate: "%{text}<br>PC1: %{x:.2f}, PC2: %{y:.2f}<extra></extra>",
                  };
                }),
              ]}
              layout={{
                xaxis: { title: `Principal Component 1 (${data.summary.pca_variance_explained[0]}% var)` },
                yaxis: { title: `Principal Component 2 (${data.summary.pca_variance_explained[1]}% var)` },
                annotations: data.pca_loadings.map((l) => ({
                  x: (l.pc1 || 0) * 2.8,
                  y: (l.pc2 || 0) * 2.8,
                  ax: 0,
                  ay: 0,
                  xref: "x" as const,
                  yref: "y" as const,
                  axref: "x" as const,
                  ayref: "y" as const,
                  showarrow: true,
                  arrowhead: 2,
                  arrowsize: 1,
                  arrowwidth: 1.5,
                  arrowcolor: "#334155",
                  text: l.feature,
                  font: { size: 10, color: "#0F172A" },
                  bgcolor: "rgba(255,255,255,0.8)",
                })),
              }}
            />
          </div>

          {/* Figure 6.3: Spatial Geographic Map of Connecticut Municipalities */}
          <PublicationChart
            figureNumber="Figure 6.3"
            title="Spatial Distribution of Connecticut Municipal Market Tiers & Median Prices"
            subtitle="Municipality centroids derived from 387,582 geocoded WKT transaction coordinates; marker size scales with median sale price."
            footnote="Coordinates filtered to Connecticut geographic bounds (lon −74° to −71°, lat 40.8° to 42.2°)."
            filename="fig_6_3_ct_spatial_clusters"
            height={400}
            data={uniqueClusters.map((cid, idx) => {
              const sub = data.towns.filter((t) => t.cluster_id === cid && t.longitude !== null && t.latitude !== null);
              return {
                x: sub.map((t) => t.longitude),
                y: sub.map((t) => t.latitude),
                text: sub.map(
                  (t) =>
                    `${t.town}<br>${t.cluster_label}<br>Median: ${fmtCurrency(t.median_sale)}<br>COD: ${t.cod} | PRD: ${t.prd}`
                ),
                type: "scatter",
                mode: "markers",
                name: sub[0]?.cluster_label || `Cluster ${cid}`,
                marker: {
                  size: sub.map((t) => Math.max(7, Math.min(22, Math.sqrt((t.median_sale || 100000) / 10000) * 2.4))),
                  color: ACADEMIC_PALETTE.series[idx % ACADEMIC_PALETTE.series.length],
                  opacity: 0.85,
                  line: { color: "#FFFFFF", width: 1 },
                },
                hovertemplate: "%{text}<extra></extra>",
              };
            })}
            layout={{
              xaxis: { title: "Longitude (°W)", range: [-73.78, -71.75] },
              yaxis: { title: "Latitude (°N)", range: [40.95, 42.08], scaleanchor: "x", scaleratio: 1.32 },
            }}
          />

          {/* Table 6.1: Cluster Profiles */}
          <AcademicTable
            tableNumber="Table 6.1"
            title="Municipal Cluster Profiles (Multivariate Market Segments)"
            subtitle="Clusters ordered from Tier 1 (highest median sale price) to value/dispersed segments."
            filename={`table_6_1_cluster_profiles_${method}`}
            columns={[
              { key: "cluster_label", label: "Market Tier / Cluster" },
              { key: "town_count", label: "Towns", align: "right" },
              { key: "median_sale", label: "Median Price", align: "right", format: (v) => fmtCurrency(v), rawFormat: (v) => fmtCurrency(v) },
              { key: "median_growth_pct", label: "Half-Span Growth", align: "right", format: (v) => fmtPct(v, 1), rawFormat: (v) => fmtPct(v, 1) },
              { key: "median_cod", label: "Med. COD", align: "right", format: (v) => fmtNumber(v, 2), rawFormat: (v) => fmtNumber(v, 2) },
              { key: "median_prd", label: "Med. PRD", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "iaao_compliant_pct", label: "IAAO Pass %", align: "right", format: (v) => fmtPct(v, 1), rawFormat: (v) => fmtPct(v, 1) },
              { key: "example_towns", label: "Representative Towns" },
            ]}
            rows={data.cluster_profiles}
          />

          {/* Table 6.2: Full Municipal IAAO Equity Ledger */}
          <AcademicTable
            tableNumber="Table 6.2"
            title="Municipal IAAO Assessment Ratio Study Ledger (Ranked by Uniformity / COD)"
            subtitle="Complete town-level audit of Median Ratio, Weighted Mean, COD (≤15), PRD (0.98–1.03), and PRB (−0.05 to +0.05)."
            filename="table_6_2_iaao_municipal_ledger"
            maxHeight={420}
            columns={[
              { key: "town", label: "Municipality" },
              { key: "tx_count", label: "n", align: "right", format: (v) => fmtNumber(v), rawFormat: (v) => fmtNumber(v) },
              { key: "median_sale", label: "Median Sale", align: "right", format: (v) => fmtCurrency(v), rawFormat: (v) => fmtCurrency(v) },
              { key: "median_ratio", label: "Med. Ratio", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "cod", label: "COD", align: "right", format: (v) => fmtNumber(v, 2), rawFormat: (v) => fmtNumber(v, 2) },
              { key: "prd", label: "PRD", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
              { key: "prb", label: "PRB", align: "right", format: (v) => fmtNumber(v, 4), rawFormat: (v) => fmtNumber(v, 4) },
              {
                key: "equity_status",
                label: "IAAO Status",
                align: "center",
                format: (v) => (
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                      v === "IAAO Compliant"
                        ? "bg-emerald-50 text-emerald-700"
                        : String(v).startsWith("Regressive")
                        ? "bg-red-50 text-red-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {v}
                  </span>
                ),
              },
              { key: "cluster_label", label: "Market Tier" },
            ]}
            rows={data.towns}
          />
        </>
      )}
    </div>
  );
};
