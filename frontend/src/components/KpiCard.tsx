import React from "react";

interface KpiCardProps {
  label: string;
  value: string;
  sublabel?: string;
  accent?: "blue" | "teal" | "amber" | "crimson" | "slate";
}

const ACCENT_BAR: Record<NonNullable<KpiCardProps["accent"]>, string> = {
  blue: "bg-blue-700",
  teal: "bg-teal-700",
  amber: "bg-amber-600",
  crimson: "bg-red-700",
  slate: "bg-slate-600",
};

export const KpiCard: React.FC<KpiCardProps> = ({ label, value, sublabel, accent = "blue" }) => {
  return (
    <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className={`absolute inset-y-0 left-0 w-1 ${ACCENT_BAR[accent]}`} />
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">{value}</p>
      {sublabel && <p className="mt-1 text-[11px] text-slate-500">{sublabel}</p>}
    </div>
  );
};
