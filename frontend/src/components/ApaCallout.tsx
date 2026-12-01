import React, { useState } from "react";
import { BookOpen, Briefcase, Check, Copy } from "lucide-react";

interface ApaCalloutProps {
  apaReport?: string;
  businessTakeaway?: string;
}

export const ApaCallout: React.FC<ApaCalloutProps> = ({ apaReport, businessTakeaway }) => {
  const [copied, setCopied] = useState(false);

  if (!apaReport && !businessTakeaway) return null;

  const copyApa = async () => {
    if (!apaReport) return;
    await navigator.clipboard.writeText(apaReport);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {apaReport && (
        <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 p-4">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-800">
              <BookOpen className="h-3.5 w-3.5" />
              Academic Statistical Summary (APA Style)
            </div>
            <button
              type="button"
              onClick={copyApa}
              className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy APA"}
            </button>
          </div>
          <p className="font-serif text-[13px] leading-relaxed text-slate-800">{apaReport}</p>
        </div>
      )}

      {businessTakeaway && (
        <div className="rounded-lg border border-teal-200/80 bg-teal-50/40 p-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-800">
            <Briefcase className="h-3.5 w-3.5" />
            Real Estate Market Interpretation
          </div>
          <p className="text-[13px] leading-relaxed text-slate-800">{businessTakeaway}</p>
        </div>
      )}
    </div>
  );
};
