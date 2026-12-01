import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  FlaskConical,
  GitBranch,
  MapPin,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { useGlobalFilter } from "../context/FilterContext";
import type { OutlierMethod } from "../types/api";
import { fmtNumber } from "../utils/format";

export type TabId =
  | "overview"
  | "distribution"
  | "hypothesis"
  | "regression"
  | "timeseries"
  | "equity";

interface LayoutProps {
  activeTab: TabId;
  onSelectTab: (t: TabId) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: TabId; num: string; label: string; desc: string; icon: React.ReactNode }[] = [
  {
    id: "overview",
    num: "01",
    label: "Overview & Audit",
    desc: "Robust KPIs & Data Quality",
    icon: <BarChart3 className="h-4 w-4" />,
  },
  {
    id: "distribution",
    num: "02",
    label: "Distribution & Outliers",
    desc: "KDE, Q-Q & Normality Lab",
    icon: <Activity className="h-4 w-4" />,
  },
  {
    id: "hypothesis",
    num: "03",
    label: "Hypothesis Testing",
    desc: "t-test, ANOVA, MWU & Effects",
    icon: <FlaskConical className="h-4 w-4" />,
  },
  {
    id: "regression",
    num: "04",
    label: "Correlation & Regression",
    desc: "OLS, Log-Log, Robust, Quantile",
    icon: <GitBranch className="h-4 w-4" />,
  },
  {
    id: "timeseries",
    num: "05",
    label: "Time Series & Forecast",
    desc: "STL, ADF/KPSS, SARIMA/HW",
    icon: <Building2 className="h-4 w-4" />,
  },
  {
    id: "equity",
    num: "06",
    label: "IAAO Equity & Clusters",
    desc: "COD/PRD/PRB, PCA & Spatial",
    icon: <MapPin className="h-4 w-4" />,
  },
];

export const Layout: React.FC<LayoutProps> = ({ activeTab, onSelectTab, children }) => {
  const { filter, updateFilter, resetFilter, meta, sampleMeta } = useGlobalFilter();
  const [townSearch, setTownSearch] = useState("");
  const [showTownDropdown, setShowTownDropdown] = useState(false);

  const filteredTowns = (meta?.towns || []).filter((t) =>
    t.town.toLowerCase().includes(townSearch.toLowerCase())
  );

  const toggleTown = (town: string) => {
    const exists = filter.towns.includes(town);
    updateFilter({
      towns: exists ? filter.towns.filter((t) => t !== town) : [...filter.towns, town],
    });
  };

  const toggleCategory = (cat: string) => {
    const exists = filter.property_categories.includes(cat);
    updateFilter({
      property_categories: exists
        ? filter.property_categories.filter((c) => c !== cat)
        : [...filter.property_categories, cat],
    });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Top Academic Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-900 font-serif text-sm font-bold text-white">
              CT
            </div>
            <div>
              <h1 className="font-serif text-lg font-bold leading-tight text-slate-900">
                Connecticut Real Estate Statistical Analytics
              </h1>
              <p className="text-[11px] text-slate-500">
                Office of Policy &amp; Management Sales Ledger (2001–2024) · Python Statistical Engine (DuckDB · SciPy · Statsmodels · Scikit-learn)
              </p>
            </div>
          </div>

          {sampleMeta && (
            <div className="hidden items-center gap-3 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs md:flex">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-teal-700" />
                <span className="text-slate-500">Active Sample:</span>
                <span className="font-mono font-semibold text-slate-900">
                  n = {fmtNumber(sampleMeta.active_rows)}
                </span>
              </div>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-[11px] text-slate-600">
                {sampleMeta.retention_pct}% of {fmtNumber(sampleMeta.total_dataset_rows)}
              </span>
              {sampleMeta.excluded_outliers > 0 && (
                <>
                  <span className="text-slate-300">|</span>
                  <span className="font-mono text-[11px] text-amber-700">
                    −{fmtNumber(sampleMeta.excluded_outliers)} outliers trimmed
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Sticky Global Statistical Hygiene Control Bar */}
        <div className="border-t border-slate-100 bg-slate-50/90">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700">
              <SlidersHorizontal className="h-3.5 w-3.5 text-blue-700" />
              <span>Global Cohort:</span>
            </div>

            {/* Year Range */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Years</span>
              <select
                value={filter.year_min}
                onChange={(e) => updateFilter({ year_min: Number(e.target.value) })}
                className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                {Array.from({ length: 24 }, (_, i) => 2001 + i).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <span className="text-slate-400">–</span>
              <select
                value={filter.year_max}
                onChange={(e) => updateFilter({ year_max: Number(e.target.value) })}
                className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                {Array.from({ length: 24 }, (_, i) => 2001 + i).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Town Multi-select Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowTownDropdown((v) => !v)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400"
              >
                Towns: {filter.towns.length === 0 ? "All (169)" : `${filter.towns.length} selected`}
              </button>
              {showTownDropdown && (
                <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded-md border border-slate-200 bg-white p-2 shadow-lg">
                  <input
                    type="text"
                    value={townSearch}
                    onChange={(e) => setTownSearch(e.target.value)}
                    placeholder="Search Connecticut towns..."
                    className="mb-2 w-full rounded border border-slate-200 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  {filter.towns.length > 0 && (
                    <button
                      type="button"
                      onClick={() => updateFilter({ towns: [] })}
                      className="mb-1.5 text-[11px] font-medium text-blue-700 hover:underline"
                    >
                      Clear selected ({filter.towns.length})
                    </button>
                  )}
                  <div className="max-h-48 space-y-0.5 overflow-y-auto">
                    {filteredTowns.slice(0, 60).map((t) => (
                      <label
                        key={t.town}
                        className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 hover:bg-slate-50"
                      >
                        <span className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={filter.towns.includes(t.town)}
                            onChange={() => toggleTown(t.town)}
                            className="rounded border-slate-300 text-blue-700"
                          />
                          <span className="text-slate-800">{t.town}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{fmtNumber(t.count)}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => setShowTownDropdown(false)}
                      className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Property Category Quick Pills */}
            <div className="flex flex-wrap items-center gap-1">
              {["Residential", "Commercial", "Vacant Land", "Apartments", "Industrial"].map((cat) => {
                const active = filter.property_categories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Arm's-Length Toggle */}
            <label className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1">
              <input
                type="checkbox"
                checked={filter.arms_length_only}
                onChange={(e) => updateFilter({ arms_length_only: e.target.checked })}
                className="rounded border-slate-300 text-blue-700"
              />
              <span className="font-medium text-slate-700">Arm&apos;s-Length Only</span>
            </label>

            {/* Outlier Treatment */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Outliers</span>
              <select
                value={filter.outlier_method}
                onChange={(e) => updateFilter({ outlier_method: e.target.value as OutlierMethod })}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="p1_p99">Trim P1–P99 (Recommended)</option>
                <option value="p5_p95">Trim P5–P95 (Strict)</option>
                <option value="iqr_1_5">IQR 1.5× Fence</option>
                <option value="iqr_3_0">IQR 3.0× Extreme Fence</option>
                <option value="none">None (Raw Unfiltered)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={resetFilter}
              className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area with Left Module Navigation */}
      <div className="mx-auto flex max-w-[1600px] gap-6 px-5 py-6">
        <aside className="hidden w-60 shrink-0 lg:block">
          <nav className="sticky top-[128px] space-y-1">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Statistical Modules
            </p>
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition ${
                    active
                      ? "border border-blue-200 bg-white text-blue-800 shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                      : "border border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900"
                  }`}
                >
                  <span className={`mt-0.5 ${active ? "text-blue-700" : "text-slate-400"}`}>
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-slate-400">{item.num}</span>
                      <span className="truncate text-xs font-semibold">{item.label}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{item.desc}</p>
                  </div>
                </button>
              );
            })}

            <div className="mt-6 rounded-lg border border-slate-200 bg-white p-3.5 text-[11px] leading-relaxed text-slate-600">
              <p className="font-semibold text-slate-800">Publication Export Ready</p>
              <p className="mt-1">
                Every figure includes native <strong>300-DPI PNG</strong> and{" "}
                <strong>Vector SVG</strong> download buttons, and every table exports to{" "}
                <strong>CSV</strong> and <strong>LaTeX (booktabs)</strong>.
              </p>
            </div>
          </nav>
        </aside>

        {/* Mobile/Tablet Tab Switcher + Page Content */}
        <main className="min-w-0 flex-1 space-y-5">
          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                  activeTab === item.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-700"
                }`}
              >
                {item.num}. {item.label}
              </button>
            ))}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
};
