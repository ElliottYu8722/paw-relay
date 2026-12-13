import { displayBcs } from "../bcs.ts";
import { logDate, shiftDate } from "../recordTime.ts";
import { APPETITE_LABEL, usableLogs, type AppetitePortion, type DailyLog } from "./model.ts";

const APPETITE_STEP: Record<AppetitePortion, number> = {
  all: 3,
  half: 2,
  most_left: 1,
  almost_none: 0,
};

export interface TrendPoint {
  date: string;
  label: string;
  weightG: number | null;
  stool: number | null;
  bcs: number | null;
  appetite: number | null;
  appetiteLabel: string | null;
  vomit: number | null;
}

export type TrendMetric = "weightG" | "stool" | "bcs" | "appetite" | "vomit";

/** One point per local calendar day. Missing days stay null so a line does not jump the gap. */
export function trendSeries(logs: DailyLog[], petId: string, days: number, today: string): TrendPoint[] {
  const count = Math.max(0, days);
  const dates = Array.from({ length: count }, (_, index) => shiftDate(today, index - (count - 1)));
  const first = dates[0];
  const byDay = new Map<string, DailyLog>();
  for (const item of usableLogs(logs, petId)) {
    const day = logDate(item);
    if (first && day >= first && day <= today) byDay.set(day, item);
  }
  return dates.map((date) => {
    const item = byDay.get(date);
    const appetite = item?.appetite && item.appetite in APPETITE_LABEL ? item.appetite : null;
    return {
      date,
      label: `${date.slice(5, 7)}/${date.slice(8, 10)}`,
      weightG: item?.weightG ?? null,
      stool: item?.stoolScore ?? null,
      bcs: item ? displayBcs(item) : null,
      appetite: appetite ? APPETITE_STEP[appetite] : null,
      appetiteLabel: appetite ? APPETITE_LABEL[appetite] : null,
      vomit: item?.vomitCount ?? null,
    };
  });
}

export function metricCount(points: TrendPoint[], metric: TrendMetric): number {
  return points.filter((item) => item[metric] != null).length;
}

export function weightChange(points: TrendPoint[]): { latestG: number | null; text: string } {
  const weighed = points.filter((item) => item.weightG != null);
  if (!weighed.length) return { latestG: null, text: "" };
  const latest = weighed[weighed.length - 1].weightG as number;
  if (weighed.length < 2) return { latestG: latest, text: `${latest} g` };
  const start = weighed[0].weightG as number;
  const delta = latest - start;
  if (!start) return { latestG: latest, text: `${latest} g` };
  const percent = (delta / start) * 100;
  const grams = `${delta > 0 ? "+" : ""}${delta} g`;
  const ratio = `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`;
  return { latestG: latest, text: `${grams}（${ratio}）` };
}

export function latestScore(points: TrendPoint[], metric: "stool" | "bcs"): number | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const value = points[index][metric];
    if (value != null) return value;
  }
  return null;
}

export function idealBand(metric: "stool" | "bcs", species: "cat" | "dog"): { low: number; high: number; label: string } {
  if (metric === "stool") return { low: 1.5, high: 2.5, label: "2 最理想" };
  if (species === "dog") return { low: 4, high: 5, label: "4–5 最理想" };
  return { low: 4.5, high: 5.5, label: "5 最理想" };
}
