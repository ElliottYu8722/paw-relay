"use client";

import React from "react";
import {
  CLINIC_REPLY_LABEL,
  DELIVERY_KIND_LABEL,
  ER_STATUS_LABEL,
  formatRelativeTime,
  ownerInboxLine,
  payloadSummary,
  URGENCY_LABEL,
} from "@/lib/cloud/format";
import type { ClinicReply, Delivery } from "@/lib/cloud/types";

const URGENCY_TONE: Record<string, string> = {
  red: "bg-rose-600 text-white",
  amber: "bg-amber-500 text-white",
  green: "bg-emerald-600 text-white",
};

export function DeliveryList({
  deliveries,
  audience,
  onReply,
  replyingId,
  onOpenChat,
  onMarkRead,
  markingReadId,
  isArchiveView = false,
  emptyMessage,
}: {
  deliveries: Delivery[];
  audience: "owner" | "vet" | "clinic";
  onReply?: (id: string, reply: ClinicReply) => void;
  replyingId?: string | null;
  onOpenChat?: (delivery: Delivery) => void;
  onMarkRead?: (delivery: Delivery) => void;
  markingReadId?: string | null;
  isArchiveView?: boolean;
  emptyMessage?: string;
}) {
  if (deliveries.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
        {emptyMessage || "雲端收件匣還沒有新紀錄。"}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {deliveries.map((delivery) => {
        const summary = payloadSummary(delivery.payload);
        const line = audience === "owner" ? ownerInboxLine(summary) : summary;
        const urgency = delivery.urgencyLevel;
        const clickable = audience === "vet" && Boolean(onOpenChat);
        return (
          <article
            key={delivery.id}
            onClick={clickable ? () => onOpenChat?.(delivery) : undefined}
            className={`rounded-xl border border-slate-200 bg-white p-4 space-y-2 transition ${
              clickable ? "cursor-pointer hover:border-brand-300 hover:bg-slate-50/70" : ""
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-950 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {DELIVERY_KIND_LABEL[delivery.kind] || delivery.kind}
                </span>
                {urgency && (
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${URGENCY_TONE[urgency]}`}>
                    {URGENCY_LABEL[urgency]}
                  </span>
                )}
                {isArchiveView && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                    已看過
                  </span>
                )}
                <span className="text-[11px] text-slate-500">{formatRelativeTime(delivery.createdAt)}</span>
              </div>

              {audience === "vet" && (
                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  {onOpenChat && (
                    <button
                      type="button"
                      onClick={() => onOpenChat(delivery)}
                      className="rounded-lg bg-brand-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-800 transition"
                    >
                      進入對話窗
                    </button>
                  )}
                  {onMarkRead && !isArchiveView && (
                    <button
                      type="button"
                      disabled={markingReadId === delivery.id}
                      onClick={() => onMarkRead(delivery)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
                    >
                      {markingReadId === delivery.id ? "處理中..." : "已看過"}
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="text-sm font-semibold text-slate-950">
              {delivery.petName}
              <span className="font-normal text-slate-500"> ・ {delivery.ownerName}</span>
            </p>
            <p className="text-[11px] text-slate-500">來自 {delivery.senderName}</p>
            {line && <p className="text-xs leading-relaxed text-slate-700">{line}</p>}
            {typeof delivery.etaMinutes === "number" && (
              <p className="inline-flex rounded-full bg-sky-50 border border-sky-200 px-2.5 py-1 text-[11px] font-semibold text-sky-900">
                出發中：約 {delivery.etaMinutes} 分鐘抵達
              </p>
            )}
            {delivery.clinicReply && (
              <p
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                  delivery.clinicReply === "accepted"
                    ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                    : "bg-rose-50 text-rose-900 border border-rose-200"
                }`}
              >
                院方回覆：{CLINIC_REPLY_LABEL[delivery.clinicReply]}
              </p>
            )}
            {audience === "clinic" && delivery.kind === "er_handover" && !delivery.clinicReply && onReply && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={replyingId === delivery.id}
                  onClick={() => onReply(delivery.id, "accepted")}
                  className="rounded-xl bg-emerald-600 px-3 py-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  已收到，請直接過來
                </button>
                <button
                  type="button"
                  disabled={replyingId === delivery.id}
                  onClick={() => onReply(delivery.id, "redirect_suggested")}
                  className="rounded-xl bg-rose-600 px-3 py-3 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  目前滿床，建議先改往他院
                </button>
              </div>
            )}
            {audience === "clinic" && delivery.urgencyLevel === "red" && (
              <p className="text-[10px] text-slate-400">{ER_STATUS_LABEL.full.mark} 紅燈交接請優先查看</p>
            )}
          </article>
        );
      })}
    </div>
  );
}
