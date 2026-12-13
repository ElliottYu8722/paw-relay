import { labelFor } from "./ai/catalog.ts";
import { filterOwnerText } from "./ai/safety.ts";
import type { SharePayload } from "./share.ts";

export const PHOTO_ON_PHONE = "照片在飼主手機上，請飼主當面出示";

const ID_RE = /\b(?:R\d{2}|Y\d{2}|E\d{2}|TX-[A-Z0-9-]+)\b/g;

export function toggleMulti(selected: string[], value: string): string[] {
  return selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value];
}

export function ownerSafeNote(raw: string): string {
  const filtered = filterOwnerText(raw);
  if (!filtered.text || filtered.text.startsWith("這段不能顯示")) return "";
  return filtered.text;
}

export function buildComplaint(story: string, extras: { open: boolean; text: string }[]): string {
  const notes = extras.filter((item) => item.open && item.text.trim()).map((item) => ownerSafeNote(item.text));
  return [story.trim(), ...notes].filter(Boolean).join("\n");
}

export function triggerLabel(trigger: { id: string; text?: string }): string {
  const text = (trigger.text || "").trim();
  if (!text || text === trigger.id || ID_RE.test(text)) {
    ID_RE.lastIndex = 0;
    return labelFor(trigger.id);
  }
  ID_RE.lastIndex = 0;
  return text;
}

export function replaceIdsWithLabels(raw: string): string {
  const text = raw.replace(/\\n/g, "\n");
  return text.replace(ID_RE, (id) => {
    const label = labelFor(id);
    return label === id ? id : label;
  });
}

export function taipeiTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function levelBadge(level?: string): { label: string; className: string } {
  if (level === "red") return { label: "紅", className: "bg-rose-600 text-white" };
  if (level === "yellow" || level === "amber") return { label: "黃", className: "bg-amber-500 text-white" };
  return { label: "綠", className: "bg-emerald-600 text-white" };
}

export function presentShare(payload: SharePayload) {
  const summary = replaceIdsWithLabels(payload.aiSummary || payload.summary || "");
  return {
    badge: levelBadge(payload.level),
    time: taipeiTime(payload.at),
    pet: payload.pet,
    complaint: payload.complaint || "",
    otherNote: payload.otherNote || "",
    triggers: (payload.triggers || []).map((item) => ({ id: item.id, label: triggerLabel(item) })),
    summaryLines: summary.split("\n").map((line) => line.trim()).filter(Boolean),
    photoIds: payload.photoIds || [],
    photoNote: payload.photoNote || "",
    dailyNote: payload.dailyNote || "",
    folder: payload.folder || null,
    raw: JSON.stringify(payload, null, 2),
  };
}
