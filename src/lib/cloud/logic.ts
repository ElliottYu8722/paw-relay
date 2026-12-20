import type {
  Clinic,
  ClinicStatusLog,
  ClinicView,
  Delivery,
  EffectiveErStatus,
  ErStatus,
} from "./types.ts";

/** A status older than 90 minutes is shown as stale. Exactly 90 minutes is still fresh. */
export const STATUS_FRESH_MS = 90 * 60 * 1000;
export const SURGE_WINDOW_MS = 30 * 60 * 1000;
export const SURGE_RED_COUNT = 3;
export const ER_DISCLAIMER = "現場狀況變動快，危急狀況請出發前先致電確認";
export const SURGE_PROMPT = "短時間收到多筆紅燈急診，要切換為『🟡 稍忙』嗎？";

export function effectiveErStatus(updatedAtIso: string, stored: ErStatus, now: number): EffectiveErStatus {
  const updated = Date.parse(updatedAtIso);
  if (!Number.isFinite(updated)) return "stale";
  if (now - updated > STATUS_FRESH_MS) return "stale";
  return stored;
}

export function isRedErHandover(delivery: Delivery, clinicId: string, now: number): boolean {
  if (delivery.targetType !== "clinic_er" || delivery.targetId !== clinicId) return false;
  if (delivery.kind !== "er_handover" || delivery.urgencyLevel !== "red") return false;
  const at = Date.parse(delivery.createdAt);
  if (!Number.isFinite(at)) return false;
  const age = now - at;
  return age >= 0 && age <= SURGE_WINDOW_MS;
}

/** Three or more red ER handovers in 30 minutes, and only while the light is still available. */
export function surgePromptFor(
  deliveries: Delivery[],
  clinicId: string,
  effective: EffectiveErStatus,
  now: number
): boolean {
  if (effective !== "available") return false;
  let count = 0;
  for (const delivery of deliveries) {
    if (isRedErHandover(delivery, clinicId, now)) count += 1;
    if (count >= SURGE_RED_COUNT) return true;
  }
  return false;
}

export function toClinicView(
  clinic: Clinic,
  logs: ClinicStatusLog[],
  deliveries: Delivery[],
  now: number
): ClinicView {
  const effectiveStatus = effectiveErStatus(clinic.erStatusUpdatedAt, clinic.erStatus, now);
  const recentLog = logs
    .filter((row) => row.clinicId === clinic.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    .slice(0, 8);
  return {
    ...clinic,
    effectiveStatus,
    recentLog,
    surgePrompt: surgePromptFor(deliveries, clinic.id, effectiveStatus, now),
    disclaimer: ER_DISCLAIMER,
  };
}
