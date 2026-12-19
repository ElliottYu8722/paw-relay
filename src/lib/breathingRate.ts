/**
 * Resting / sleeping respiratory rate.
 * The clinic sets any alert per pet. This module never invents a number
 * and never changes the rules-only triage light.
 */

export type BreathState = "asleep" | "awake_rest";
export type BreathDurationSec = 30 | 60;

export const BREATH_STATE_LABEL: Record<BreathState, string> = {
  asleep: "睡著",
  awake_rest: "醒著休息",
};

export const RESPIRATORY_ALERT_MESSAGE = "已超過獸醫師設定的提醒值，請聯絡您的獸醫師";

export const BREATHING_GUIDE_STEPS = [
  "按開始",
  "看著胸口起伏，每呼吸一次點一下",
  "看結果",
] as const;

export const BREATHING_GUIDE_STORAGE_KEY = "paw-breathing-guide-dismissed";

const HEART_TERM = /心臟|心衰|心肌|二尖瓣/;
const BREATH_TERM = /呼吸|喘|張口|胸腹/;

export interface BreathReading {
  state: BreathState;
  bpm: number;
  tapCount: number;
  durationSec: BreathDurationSec;
}

export interface StoredBreathReading extends BreathReading {
  id?: string;
}

export interface BreathChartPoint {
  label: string;
  bpm?: number;
  state?: BreathState | null;
}

export interface BreathChartRow {
  label: string;
  asleep: number | null;
  awakeRest: number | null;
}

export function breathStateLabel(state: BreathState): string {
  return BREATH_STATE_LABEL[state];
}

/** ×2 for a 30s count, ×1 for a 60s count. */
export function breathsPerMinute(tapCount: number, durationSec: BreathDurationSec): number {
  const taps = Number.isFinite(tapCount) ? Math.max(0, tapCount) : 0;
  return durationSec === 30 ? taps * 2 : taps * 1;
}

/**
 * Alert only when a vet threshold exists and the reading is strictly above it.
 * No threshold → no alert. Equality is not an alert.
 */
export function thresholdAlert(bpm: number, threshold: number | null | undefined): string | null {
  if (typeof threshold !== "number" || !Number.isFinite(threshold)) return null;
  if (!Number.isFinite(bpm)) return null;
  if (bpm > threshold) return RESPIRATORY_ALERT_MESSAGE;
  return null;
}

export function parseVetThresholdInput(
  raw: string
): { ok: true; value: number | null } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return { ok: false };
  return { ok: true, value };
}

export function storeReading(
  existing: StoredBreathReading[],
  reading: StoredBreathReading
): { asleep: StoredBreathReading[]; awakeRest: StoredBreathReading[]; all: StoredBreathReading[] } {
  const all = [...existing, reading];
  return {
    all,
    asleep: all.filter((row) => row.state === "asleep"),
    awakeRest: all.filter((row) => row.state === "awake_rest"),
  };
}

export function readingsByState(existing: StoredBreathReading[]): {
  asleep: number[];
  awakeRest: number[];
} {
  return {
    asleep: existing.filter((row) => row.state === "asleep").map((row) => row.bpm),
    awakeRest: existing.filter((row) => row.state === "awake_rest").map((row) => row.bpm),
  };
}

export function toBreathChartRows(points: BreathChartPoint[]): BreathChartRow[] {
  return points
    .filter((point) => typeof point.bpm === "number" && Number.isFinite(point.bpm))
    .map((point) => ({
      label: point.label,
      asleep: point.state === "asleep" ? (point.bpm as number) : null,
      awakeRest: point.state === "awake_rest" ? (point.bpm as number) : null,
    }));
}

export function isRespiratoryRateTracker(tracker: {
  title?: string;
  metricDefs?: { key: string; label?: string }[];
}): boolean {
  const defs = tracker.metricDefs || [];
  if (defs.some((def) => def.key === "srr" || /呼吸次數/.test(def.label || ""))) return true;
  return /呼吸次數/.test(tracker.title || "");
}

export function respiratoryMetricKey(tracker: {
  metricDefs: { key: string; label?: string }[];
}): string | null {
  const hit = tracker.metricDefs.find((def) => def.key === "srr" || /呼吸次數/.test(def.label || ""));
  return hit?.key ?? null;
}

export interface HeartEmergencyInput {
  level: string;
  chiefComplaintTimeline: string;
  keyObservations?: string[];
  otherComplaintNote?: string;
  authorizedHistory?: { chronicConditions?: string[] };
}

/**
 * True only for a red (emergency) result that is about the heart.
 * Read-only: callers must not write this back onto the triage light.
 */
export function isHeartRelatedEmergency(input: HeartEmergencyInput): boolean {
  if (input.level !== "red") return false;
  const narrative = [
    input.chiefComplaintTimeline,
    input.otherComplaintNote || "",
    ...(input.keyObservations || []),
  ].join("\n");
  const history = (input.authorizedHistory?.chronicConditions || []).join("\n");
  if (HEART_TERM.test(narrative)) return true;
  if (HEART_TERM.test(history) && BREATH_TERM.test(narrative)) return true;
  return false;
}

type KeyValueStore = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

export function isBreathingGuideDismissed(storage: KeyValueStore): boolean {
  try {
    return storage.getItem(BREATHING_GUIDE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissBreathingGuide(storage: KeyValueStore): void {
  try {
    storage.setItem(BREATHING_GUIDE_STORAGE_KEY, "1");
  } catch {
    // Private mode or a blocked store: the guide can show again next time.
  }
}

export async function acquireScreenWakeLock(nav: {
  wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
}): Promise<{ release: () => Promise<void> } | null> {
  try {
    if (!nav.wakeLock?.request) return null;
    return await nav.wakeLock.request("screen");
  } catch {
    return null;
  }
}

export function notifyMeasurementDone(nav: {
  vibrate?: (pattern: number | number[]) => boolean;
}): void {
  try {
    if (typeof nav.vibrate !== "function") return;
    nav.vibrate(200);
  } catch {
    // Vibration is optional.
  }
}
