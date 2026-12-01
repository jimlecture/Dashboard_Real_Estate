import React, { useEffect, useRef, useState } from "react";
import Plotly from "plotly.js-dist-min";
import { Check, Download, FileCode2 } from "lucide-react";

interface PublicationChartProps {
  figureNumber: string;
  title: string;
  subtitle?: string;
  footnote?: string;
  filename: string;
  data: Partial<Plotly.PlotData>[];
  layout?: Partial<Plotly.Layout>;
  height?: number;
  exportWidth?: number;
  exportHeight?: number;
}

export const PublicationChart: React.FC<PublicationChartProps> = ({
  figureNumber,
  title,
  subtitle,
  footnote,
  filename,
  data,
  layout,
  height = 380,
  exportWidth = 1200,
  exportHeight = 640,
}) => {
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const mergedLayout: Partial<Plotly.Layout> = {
    autosize: true,
    height,
    paper_bgcolor: "#FFFFFF",
    plot_bgcolor: "#FFFFFF",
    font: {
      family: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif",
      size: 12,
      color: "#1E293B",
    },
    margin: { t: 36, r: 24, b: 52, l: 64, ...(layout?.margin || {}) },
    hoverlabel: {
      bgcolor: "#0F172A",
      bordercolor: "#0F172A",
      font: { family: "Inter, sans-serif", size: 12, color: "#FFFFFF" },
    },
    legend: {
      orientation: "h",
      yanchor: "bottom",
      y: 1.03,
      xanchor: "left",
      x: 0,
      bgcolor: "rgba(255,255,255,0.85)",
      font: { size: 11, color: "#334155" },
      ...(layout?.legend || {}),
    },
    xaxis: {
      gridcolor: "#E2E8F0",
      linecolor: "#94A3B8",
      linewidth: 1,
      zerolinecolor: "#CBD5E1",
      tickfont: { size: 11, color: "#334155" },
      titlefont: { size: 12, color: "#0F172A" },
      ...(layout?.xaxis || {}),
    },
    yaxis: {
      gridcolor: "#E2E8F0",
      linecolor: "#94A3B8",
      linewidth: 1,
      zerolinecolor: "#CBD5E1",
      tickfont: { size: 11, color: "#334155" },
      titlefont: { size: 12, color: "#0F172A" },
      ...(layout?.yaxis || {}),
    },
    ...layout,
  };

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;

    Plotly.react(el, data as Plotly.Data[], mergedLayout, {
      responsive: true,
      displayModeBar: "hover",
      displaylogo: false,
      modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d", "toImage"],
    });

    const ro = new ResizeObserver(() => {
      if (plotRef.current) {
        Plotly.Plots.resize(plotRef.current);
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
    };
  }, [data, JSON.stringify(layout), height]);

  const handleExport = async (format: "png" | "svg") => {
    try {
      setExportStatus(`Saving ${format.toUpperCase()}...`);
      const tempDiv = document.createElement("div");
      tempDiv.style.position = "fixed";
      tempDiv.style.left = "-99999px";
      tempDiv.style.top = "-99999px";
      tempDiv.style.width = `${exportWidth}px`;
      tempDiv.style.height = `${exportHeight}px`;
      document.body.appendChild(tempDiv);

      const cleanTitle = subtitle
        ? `<b>${figureNumber}. ${title}</b><br><span style="font-size:12px;color:#475569">${subtitle}</span>`
        : `<b>${figureNumber}. ${title}</b>`;

      const existingAnnotations = Array.isArray(mergedLayout.annotations) ? mergedLayout.annotations : [];
      const exportAnnotations = footnote
        ? [
            ...existingAnnotations,
            {
              text: footnote,
              xref: "paper" as const,
              yref: "paper" as const,
              x: 0,
              y: -0.17,
              xanchor: "left" as const,
              yanchor: "top" as const,
              showarrow: false,
              font: { size: 10.5, color: "#64748B", family: "Inter, sans-serif" },
            },
          ]
        : existingAnnotations;

      const exportLayout: Partial<Plotly.Layout> = {
        ...mergedLayout,
        autosize: false,
        width: exportWidth,
        height: exportHeight,
        title: {
          text: cleanTitle,
          x: 0.02,
          xanchor: "left",
          y: 0.96,
          font: { family: "Georgia, serif", size: 16, color: "#0F172A" },
        },
        margin: {
          t: subtitle ? 86 : 68,
          r: 40,
          b: footnote ? 96 : 64,
          l: Math.max(76, mergedLayout.margin?.l || 64),
        },
        annotations: exportAnnotations,
      };

      await Plotly.newPlot(tempDiv, data as Plotly.Data[], exportLayout, { staticPlot: true });
      await Plotly.downloadImage(tempDiv, {
        format,
        filename,
        width: exportWidth,
        height: exportHeight,
        scale: format === "png" ? 3 : 1,
      });

      Plotly.purge(tempDiv);
      document.body.removeChild(tempDiv);
      setExportStatus(`Saved ${format.toUpperCase()}`);
      setTimeout(() => setExportStatus(null), 1800);
    } catch (err) {
      console.error("Chart export failed:", err);
      setExportStatus(null);
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-700">
              {figureNumber}
            </span>
            <h3 className="font-serif text-base font-semibold text-slate-900">{title}</h3>
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-1.5">
          {exportStatus && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700">
              <Check className="h-3 w-3" /> {exportStatus}
            </span>
          )}
          <button
            type="button"
            onClick={() => handleExport("png")}
            title="Download publication-grade 300-DPI PNG (3600×1920 px)"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
          >
            <Download className="h-3.5 w-3.5" />
            PNG 300 DPI
          </button>
          <button
            type="button"
            onClick={() => handleExport("svg")}
            title="Download scalable vector SVG for LaTeX / Word / Journals"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            SVG
          </button>
        </div>
      </div>

      <div className="px-3 pt-2 pb-1">
        <div ref={plotRef} className="w-full" style={{ minHeight: height }} />
      </div>

      {footnote && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-2 text-[11px] leading-relaxed text-slate-500">
          <span className="font-semibold text-slate-600">Note.</span> {footnote}
        </div>
      )}
    </section>
  );
};
