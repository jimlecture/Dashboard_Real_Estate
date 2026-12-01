export const ACADEMIC_PALETTE = {
  blue: "#1D4ED8",
  teal: "#0F766E",
  amber: "#D97706",
  crimson: "#B91C1C",
  violet: "#6D28D9",
  slate: "#475569",
  sky: "#0284C7",
  emerald: "#059669",
  series: ["#1D4ED8", "#0F766E", "#D97706", "#B91C1C", "#6D28D9", "#0284C7", "#475569"],
};

export function fmtCurrency(val: number | null | undefined, compact = false): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  if (compact) {
    const abs = Math.abs(val);
    if (abs >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `$${(val / 1e3).toFixed(1)}K`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(val);
}

export function fmtNumber(val: number | null | undefined, digits = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(val);
}

export function fmtMetricValue(val: number | null | undefined, metric: string): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  if (metric === "sales_ratio" || metric === "median_ratio") {
    return fmtNumber(val, 4);
  }
  if (metric === "volume") {
    return fmtNumber(val, 0);
  }
  return fmtCurrency(val);
}

export function fmtPct(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${val.toFixed(digits)}%`;
}
