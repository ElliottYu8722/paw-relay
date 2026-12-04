"use client";

import { ShieldAlert } from "lucide-react";
import { OFFICIAL_DISCLAIMER } from "@/data/demoData";

interface DisclaimerBannerProps {
  compact?: boolean;
  label?: string;
}

export function DisclaimerBanner({ compact = false, label }: DisclaimerBannerProps) {
  return (
    <div
      className={`rounded-2xl border border-tealcare-200/80 bg-tealcare-50/70 text-tealcare-900 ${
        compact ? "px-3 py-2 text-[11px] leading-relaxed" : "px-4 py-3 text-xs leading-relaxed"
      }`}
      role="note"
      aria-label="醫療合規提示"
    >
      <div className="flex items-start gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0 text-tealcare-600 mt-0.5" />
        <div>
          {label && <span className="font-semibold text-tealcare-800 mr-1.5">[{label}]</span>}
          <span>{OFFICIAL_DISCLAIMER}</span>
        </div>
      </div>
    </div>
  );
}
