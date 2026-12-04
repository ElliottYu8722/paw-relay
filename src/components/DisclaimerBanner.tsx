"use client";

import { Info } from "lucide-react";
import { OFFICIAL_DISCLAIMER } from "@/data/demoData";

interface DisclaimerBannerProps {
  compact?: boolean;
  label?: string;
}

export function DisclaimerBanner({ compact = false, label }: DisclaimerBannerProps) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-slate-50/90 text-slate-600 ${
        compact ? "px-3.5 py-2.5 text-[11px] leading-relaxed" : "px-4 py-3 text-xs leading-relaxed"
      }`}
      role="note"
      aria-label="醫療合規提示"
    >
      <div className="flex items-start gap-2.5">
        <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" strokeWidth={1.75} />
        <div>
          {label && (
            <span className="font-semibold text-slate-800 mr-1.5">{label}</span>
          )}
          <span>{OFFICIAL_DISCLAIMER}</span>
        </div>
      </div>
    </div>
  );
}
