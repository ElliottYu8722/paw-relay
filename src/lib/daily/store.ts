import { formatLocalDate, formatLocalDateTime, readStoredTime } from "../localDate.ts";
import { blankLog, demoWeek, type DailyLog, type DoseCheck, type TokenUse } from "./model.ts";
import type { AdviceLevel } from "../../data/dailyThresholds.ts";
import type { CareTask } from "../carePlan.ts";
import type { CaseFolder } from "../timeline.ts";

const KEY = "paw_daily_v1";
const DEMO_KEY = "paw_daily_demo_v1";
export const DEMO_FLAG = "paw-demo-on";

function activeKey(): string {
  if (typeof localStorage !== "undefined" && localStorage.getItem(DEMO_FLAG) === "1") return DEMO_KEY;
  return KEY;
}

export interface DailyAssessment {
  petId: string;
  recordDate?: string;
  at: string;
  level: AdviceLevel;
  text: string;
  detailKind?: "rules" | "changes";
  ruleIds: string[];
  tokens: TokenUse | null;
}

export interface ShareRecord {
  id: string;
  petId: string;
  at: string;
  code: string;
}

interface Bag {
  logs: DailyLog[];
  checks: DoseCheck[];
  assessments: DailyAssessment[];
  shares: ShareRecord[];
  folders: CaseFolder[];
  tasks: CareTask[];
}

function emptyBag(): Bag {
  return { logs: [], checks: [], assessments: [], shares: [], folders: [], tasks: [] };
}

export function loadBag(): Bag {
  if (typeof localStorage === "undefined") return emptyBag();
  try {
    const parsed = JSON.parse(localStorage.getItem(activeKey()) || "") as Partial<Bag>;
    return {
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      checks: Array.isArray(parsed.checks) ? parsed.checks : [],
      assessments: Array.isArray(parsed.assessments) ? parsed.assessments : [],
      shares: Array.isArray(parsed.shares) ? parsed.shares : [],
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    return emptyBag();
  }
}

function saveBag(bag: Bag) {
  localStorage.setItem(activeKey(), JSON.stringify(bag));
}

export function upsertLog(log: DailyLog): Bag {
  const bag = loadBag();
  const logs = bag.logs.filter((item) => !(item.petId === log.petId && item.date === log.date));
  const next = { ...bag, logs: [...logs, log] };
  saveBag(next);
  return next;
}

export function setDose(check: DoseCheck): Bag {
  const bag = loadBag();
  const checks = bag.checks.filter((item) => !(item.petId === check.petId && item.medId === check.medId && item.slot === check.slot && item.date === check.date));
  const nextCheck = check.done ? { ...check, checkedAt: check.checkedAt || formatLocalDateTime(new Date()) } : { ...check, checkedAt: undefined };
  const next = { ...bag, checks: [...checks, nextCheck] };
  saveBag(next);
  return next;
}

function assessmentDay(row: DailyAssessment): string {
  return row.recordDate || readStoredTime(row.at).date;
}

export function saveAssessment(row: DailyAssessment): Bag {
  const bag = loadBag();
  const day = assessmentDay(row);
  const kept = bag.assessments.filter((item) => !(item.petId === row.petId && assessmentDay(item) === day));
  const next = { ...bag, assessments: [{ ...row, recordDate: day }, ...kept].slice(0, 40) };
  saveBag(next);
  return next;
}

export function latestAssessment(petId: string): DailyAssessment | null {
  return loadBag().assessments.find((item) => item.petId === petId) || null;
}

export function logFor(petId: string, date: string): DailyLog | null {
  return loadBag().logs.find((item) => item.petId === petId && item.date === date) || null;
}

export function todayLog(petId: string, species: "cat" | "dog", date: string): DailyLog {
  return logFor(petId, date) || blankLog(petId, species, date);
}

export function recordShare(row: ShareRecord): Bag {
  const bag = loadBag();
  const next = { ...bag, shares: [row, ...bag.shares].slice(0, 30) };
  saveBag(next);
  return next;
}

export function saveTasks(tasks: CareTask[]): Bag {
  const bag = loadBag();
  const next = { ...bag, tasks };
  saveBag(next);
  return next;
}

export function startDemoDaily(petId: string, today = formatLocalDate(new Date())) {
  localStorage.setItem(DEMO_FLAG, "1");
  const logs = demoWeek(today).map((item) => ({ ...item, petId }));
  const bag: Bag = {
    ...emptyBag(),
    logs,
    assessments: [
      {
        petId,
        recordDate: today,
        at: `${today}T09:00:00`,
        level: "triage",
        text: "這週吃得變少，最後一天有勾選尿不出來。",
        detailKind: "rules",
        ruleIds: ["URINE-BLOCK"],
        tokens: { prompt: 0, output: 0, total: 0 },
      },
    ],
    tasks: [
      { id: "demo-task", petId, kind: "watch", title: "觀察食慾", createdAt: `${today}T09:00:00`, doneDates: [today] },
    ],
  };
  localStorage.setItem(DEMO_KEY, JSON.stringify(bag));
}

export function clearDemoDaily() {
  localStorage.removeItem(DEMO_FLAG);
  localStorage.removeItem(DEMO_KEY);
}

/** keep = the stored flag says Demo is on. clear = Demo is off, so leftovers go. */
export function demoBootAction(storedFlag: string | null): "keep" | "clear" {
  return storedFlag === "1" ? "keep" : "clear";
}

/** Drop leftover demo keys when the sandbox itself is not open. */
export function clearStaleDemo(demoActive: boolean) {
  if (demoActive || typeof localStorage === "undefined") return;
  if (localStorage.getItem(DEMO_FLAG) === "1" || localStorage.getItem(DEMO_KEY)) clearDemoDaily();
}

export function saveFolders(folders: CaseFolder[]): Bag {
  const bag = loadBag();
  const next = { ...bag, folders };
  saveBag(next);
  return next;
}
