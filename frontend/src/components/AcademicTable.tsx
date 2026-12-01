import React, { useState } from "react";
import { Check, Copy, Download } from "lucide-react";

export interface TableColumn<T = Record<string, any>> {
  key: string;
  label: string;
  align?: "left" | "right" | "center";
  format?: (val: any, row: T) => React.ReactNode;
  rawFormat?: (val: any, row: T) => string;
}

interface AcademicTableProps<T = Record<string, any>> {
  tableNumber: string;
  title: string;
  subtitle?: string;
  footnote?: string;
  columns: TableColumn<T>[];
  rows: T[];
  filename: string;
  maxHeight?: number;
}

function escapeLatex(str: string): string {
  return str
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

export function AcademicTable<T extends Record<string, any>>({
  tableNumber,
  title,
  subtitle,
  footnote,
  columns,
  rows,
  filename,
  maxHeight,
}: AcademicTableProps<T>) {
  const [copied, setCopied] = useState(false);

  const getPlainCell = (col: TableColumn<T>, row: T): string => {
    const val = row[col.key];
    if (col.rawFormat) return col.rawFormat(val, row);
    if (val === null || val === undefined) return "—";
    return String(val);
  };

  const handleDownloadCsv = () => {
    const header = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(",");
    const body = rows
      .map((r) =>
        columns
          .map((c) => `"${getPlainCell(c, r).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyLatex = async () => {
    const colSpec = columns.map((c) => (c.align === "right" ? "r" : c.align === "center" ? "c" : "l")).join("");
    const header = columns.map((c) => `\\textbf{${escapeLatex(c.label)}}`).join(" & ") + " \\\\";
    const body = rows
      .map((r) => columns.map((c) => escapeLatex(getPlainCell(c, r))).join(" & ") + " \\\\")
      .join("\n    ");
    const latex = [
      "\\begin{table}[htbp]",
      "  \\centering",
      `  \\caption{${escapeLatex(title)}}`,
      `  \\begin{tabular}{${colSpec}}`,
      "    \\toprule",
      `    ${header}`,
      "    \\midrule",
      `    ${body}`,
      "    \\bottomrule",
      "  \\end{tabular}",
      footnote ? `  \\\\[4pt]\\footnotesize\\textit{Note.} ${escapeLatex(footnote)}` : "",
      "\\end{table}",
    ]
      .filter(Boolean)
      .join("\n");

    await navigator.clipboard.writeText(latex);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-700">
              {tableNumber}
            </span>
            <h3 className="font-serif text-base font-semibold text-slate-900">{title}</h3>
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleCopyLatex}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied LaTeX" : "Copy LaTeX"}
          </button>
        </div>
      </div>

      <div
        className="overflow-x-auto px-5 py-3"
        style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}
      >
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-t-2 border-b border-slate-800 text-slate-700">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-2 px-2.5 font-semibold tracking-wide ${
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                      ? "text-center"
                      : "text-left"
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 border-b-2 border-slate-800">
            {rows.map((row, idx) => (
              <tr key={idx} className="hover:bg-slate-50/80">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-2 px-2.5 ${
                      col.align === "right"
                        ? "text-right font-mono tabular-nums text-slate-800"
                        : col.align === "center"
                        ? "text-center text-slate-700"
                        : "text-left text-slate-800"
                    }`}
                  >
                    {col.format ? col.format(row[col.key], row) : row[col.key] ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {footnote && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-2 text-[11px] leading-relaxed text-slate-500">
          <span className="font-semibold text-slate-600">Note.</span> {footnote}
        </div>
      )}
    </section>
  );
}
