import { filterOwnerText } from "../ai/safety.ts";
import type { ClinicReply, DeliveryKind, EffectiveErStatus, ErStatus, UrgencyLevel } from "./types.ts";

export const ER_STATUS_LABEL: Record<ErStatus | EffectiveErStatus, { mark: string; label: string }> = {
  available: { mark: "🟢", label: "空閒／可立即接診" },
  busy: { mark: "🟡", label: "稍忙／需等候（約 15–30 分鐘）" },
  full: { mark: "🔴", label: "滿載／建議先電聯或改往他院" },
  closed: { mark: "⚫", label: "休診中" },
  stale: { mark: "⚪", label: "狀態未即時更新，建議先致電確認" },
};

export const CLINIC_REPLY_LABEL: Record<ClinicReply, string> = {
  accepted: "已收到，請直接過來",
  redirect_suggested: "目前滿床，建議先改往他院",
};

export const DELIVERY_KIND_LABEL: Record<DeliveryKind, string> = {
  visit: "就診紀錄",
  care: "照護提醒",
  lab: "血檢報告",
  imaging: "影像報告",
  er_handover: "急診交接",
  message: "對話訊息",
};

export const URGENCY_LABEL: Record<UrgencyLevel, string> = {
  red: "紅燈",
  amber: "黃燈",
  green: "綠燈",
};

export function formatRelativeTime(iso: string, now = Date.now()): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return "剛剛";
  if (minutes < 60) return `${minutes} 分鐘前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小時前`;
  return `${Math.floor(hours / 24)} 天前`;
}

export function payloadSummary(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const summary = (payload as { summary?: unknown }).summary;
  return typeof summary === "string" ? summary.trim() : "";
}

/** Owner-facing inbox line. Disease names, drug names, and doses are removed. */
export function ownerInboxLine(summary: string): string {
  const trimmed = summary.trim();
  if (!trimmed) return "";
  const filtered = filterOwnerText(trimmed);
  if (!filtered.text || filtered.text.startsWith("這段不能顯示")) {
    return "已收到一筆照護紀錄。請以獸醫師當面說明為準。";
  }
  return filtered.text;
}
