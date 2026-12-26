"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { OFFICIAL_DISCLAIMER } from "@/data/demoData";

interface DisclaimerBannerProps {
  compact?: boolean;
  label?: string;
}

export function DisclaimerBanner({ compact = false, label }: DisclaimerBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (compact) {
    return (
      <div
        className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500"
        role="note"
        aria-label="醫療合規提示"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.75} />
            <span className="truncate font-medium text-slate-600">
              {label || "本系統資訊僅供照護輔助參考，不取代獸醫師診斷。"}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-400 hover:text-slate-700 transition"
          >
            {expanded ? "收合" : "聲明"}
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
        {expanded && (
          <p className="mt-1.5 pt-1.5 border-t border-slate-200/70 leading-relaxed text-slate-600">
            {OFFICIAL_DISCLAIMER}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border border-slate-200/90 bg-slate-50/90 px-4 py-3 text-xs leading-relaxed text-slate-600"
      role="note"
      aria-label="醫療合規提示"
    >
      <div className="flex items-start gap-2.5">
        <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" strokeWidth={1.75} />
        <div>
          {label && <span className="font-semibold text-slate-800 mr-1.5">{label}</span>}
          <span>{OFFICIAL_DISCLAIMER}</span>
        </div>
      </div>
    </div>
  );
}
