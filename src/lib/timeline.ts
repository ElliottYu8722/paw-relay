import { APPETITE_LABEL, type AppetitePortion } from "./daily/model.ts";
import { readStoredTime } from "./localDate.ts";
import { recordDisplay, recordSortStamp, type DayPeriod } from "./recordTime.ts";

export type TimelineKind = "daily" | "assessment" | "triage" | "share" | "visit" | "lab" | "dose" | "reminder" | "task";

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  at: string;
  sortAt: number;
  whenLabel?: string;
  backfilled?: boolean;
  title: string;
  detail: string;
  alert: boolean;
  photoRef?: string;
  assessmentText?: string;
}

export interface TimelineSource {
  petId: string;
  logs: {
    date: string;
    weightG: number | null;
    appetite: string | null;
    urineBlocked: boolean;
    vomitCount: number | null;
    stoolScore?: number | null;
    note: string;
    uncertainPet: boolean;
    recordDate?: string;
    period?: DayPeriod;
    exactTime?: string;
    savedAt?: string;
    backfilled?: boolean;
  }[];
  assessments: { at: string; level: string; text: string; recordDate?: string }[];
  handovers: { id: string; createdAt: string; level: string; actionTitle: string; chiefComplaintTimeline: string; period?: DayPeriod; exactTime?: string; backfilled?: boolean }[];
  shares: { id: string; at: string; code: string }[];
  diaries: { id: string; date: string; time?: string; summary: string; tags: string[]; photoRef?: string; recordDate?: string; period?: DayPeriod; exactTime?: string; savedAt?: string; backfilled?: boolean }[];
  labs: { id: string; date: string; labName: string; photoRef?: string; recordDate?: string; period?: DayPeriod; exactTime?: string; savedAt?: string; backfilled?: boolean }[];
  doses: { date: string; medId: string; slot: string; done: boolean; checkedAt?: string }[];
  reminders: { text: string; due: string }[];
  tasks?: { id: string; createdAt: string; title: string; kind: string; doneDates: string[] }[];
  visits?: { id: string; date: string; clinicName: string; chiefComplaint?: string }[];
}

export interface CaseFolder {
  id: string;
  petId: string;
  name: string;
  status: "open" | "closed";
  refs: { kind: TimelineKind; id: string }[];
}

export interface FolderSnapshot {
  name: string;
  status: "open" | "closed";
  entries: { id: string; at: string; title: string; detail: string; alert: boolean; photoRef?: string }[];
  trend: { date: string; weightKg: number | null }[];
}

function appetiteLine(value: string | null | undefined): string {
  if (!value) return "";
  const label = APPETITE_LABEL[value as AppetitePortion];
  return label ? `食慾 ${label}` : "";
}

function timedAt(day: string, exact?: string): string {
  if (exact && /^\d{2}:\d{2}$/.test(exact)) return `${day}T${exact}:00`;
  return day;
}

function placed(input: { recordDate: string; period?: DayPeriod; exactTime?: string; savedAt?: string; backfilled?: boolean }): Pick<TimelineItem, "at" | "sortAt" | "whenLabel" | "backfilled"> {
  const at = timedAt(input.recordDate, input.exactTime);
  return {
    at,
    sortAt: recordSortStamp(input),
    whenLabel: input.exactTime ? undefined : input.period ? recordDisplay({ recordDate: input.recordDate, period: input.period }) : undefined,
    backfilled: input.backfilled,
  };
}

export function buildTimeline(source: TimelineSource): TimelineItem[] {
  const assessmentByDay = new Map<string, { text: string; level: string; stamp: number }>();
  for (const row of source.assessments) {
    const day = row.recordDate || readStoredTime(row.at).date;
    const stamp = readStoredTime(row.at).stamp;
    const prev = assessmentByDay.get(day);
    if (!prev || stamp >= prev.stamp) assessmentByDay.set(day, { text: row.text, level: row.level, stamp });
  }
  const items: TimelineItem[] = [];
  const usedDays = new Set<string>();
  for (const log of source.logs) {
    if (log.uncertainPet) continue;
    const day = log.recordDate || log.date;
    usedDays.add(day);
    const note = assessmentByDay.get(day);
    const bits = [
      log.weightG ? `體重 ${log.weightG} g` : "",
      appetiteLine(log.appetite),
      log.stoolScore ? `便便 ${log.stoolScore}` : "",
      log.vomitCount ? `嘔吐 ${log.vomitCount} 次` : "",
      log.note,
    ].filter(Boolean);
    items.push({
      id: `daily:${source.petId}:${day}`,
      kind: "daily",
      ...placed({ recordDate: day, period: log.period, exactTime: log.exactTime, savedAt: log.savedAt, backfilled: log.backfilled }),
      title: "每日紀錄",
      detail: bits.join("。") || "有紀錄",
      assessmentText: note?.text,
      alert: log.urineBlocked || (log.vomitCount || 0) >= 2 || Boolean(note && note.level !== "watch"),
    });
  }
  for (const [day, note] of assessmentByDay) {
    if (usedDays.has(day)) continue;
    items.push({
      id: `daily:${source.petId}:${day}`,
      kind: "daily",
      at: day,
      sortAt: note.stamp,
      title: "每日紀錄",
      detail: "有紀錄",
      assessmentText: note.text,
      alert: note.level !== "watch",
    });
  }
  for (const row of source.handovers) {
    const day = readStoredTime(row.createdAt).date;
    const exact = row.exactTime || (readStoredTime(row.createdAt).dateOnly ? undefined : readStoredTime(row.createdAt).display.slice(11));
    items.push({
      id: `triage:${row.id}`,
      kind: "triage",
      ...placed({ recordDate: day, period: row.period, exactTime: exact, backfilled: row.backfilled }),
      title: `急診分流・${row.actionTitle}`,
      detail: row.chiefComplaintTimeline,
      alert: row.level === "red" || row.level === "amber",
    });
  }
  for (const row of source.shares) {
    items.push({
      id: `share:${row.id}`,
      kind: "share",
      at: row.at,
      sortAt: readStoredTime(row.at).stamp,
      title: "到院前分享碼",
      detail: row.code,
      alert: false,
    });
  }
  for (const row of source.diaries) {
    const day = row.recordDate || row.date;
    const exact = row.exactTime || row.time;
    items.push({
      id: `visit:${row.id}`,
      kind: "visit",
      ...placed({ recordDate: day, period: row.period, exactTime: exact, savedAt: row.savedAt, backfilled: row.backfilled }),
      title: row.tags.includes("就診摘要") ? "看診白話說明" : "健康日記",
      detail: row.summary,
      alert: false,
      photoRef: row.photoRef,
    });
  }
  for (const row of source.labs) {
    const day = row.recordDate || row.date;
    items.push({
      id: `lab:${row.id}`,
      kind: "lab",
      ...placed({ recordDate: day, period: row.period, exactTime: row.exactTime, savedAt: row.savedAt, backfilled: row.backfilled }),
      title: "血檢",
      detail: row.labName || "檢驗報告",
      alert: false,
      photoRef: row.photoRef,
    });
  }
  for (const row of source.doses) {
    if (!row.done) continue;
    items.push({
      id: `dose:${source.petId}:${row.date}:${row.medId}:${row.slot}`,
      kind: "dose",
      at: row.checkedAt || row.date,
      sortAt: readStoredTime(row.checkedAt || row.date).stamp,
      title: "用藥已勾",
      detail: `${row.slot} ${row.medId}`,
      alert: false,
    });
  }
  for (const row of source.tasks || []) {
    items.push({
      id: `task:${row.id}`,
      kind: "task",
      at: row.createdAt,
      sortAt: readStoredTime(row.createdAt).stamp,
      title: row.kind === "med" ? "給藥待辦" : row.kind === "revisit" ? "回診待辦" : "觀察待辦",
      detail: `${row.title}。完成 ${row.doneDates.length} 次`,
      alert: row.doneDates.length === 0,
    });
  }
  for (const row of source.visits || []) {
    items.push({
      id: `clinic:${row.id}`,
      kind: "visit",
      at: row.date,
      sortAt: readStoredTime(row.date).stamp,
      title: "就診紀錄",
      detail: [row.clinicName, row.chiefComplaint].filter(Boolean).join("・"),
      alert: false,
    });
  }
  for (const row of source.reminders) {
    const overdue = row.due <= (source.logs[0] ? (source.logs[0].recordDate || source.logs[0].date) : "") || row.due <= readStoredTime(new Date().toISOString()).date;
    items.push({
      id: `reminder:${row.due}:${row.text}`,
      kind: "reminder",
      at: row.due,
      sortAt: readStoredTime(row.due).stamp,
      title: "照護提醒",
      detail: row.text,
      alert: overdue,
    });
  }
  return items.sort((a, b) => b.sortAt - a.sortAt || b.id.localeCompare(a.id));
}

export function createFolder(petId: string, name: string, now: string): CaseFolder | null {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return null;
  return { id: `folder-${now}`, petId, name: trimmed, status: "open", refs: [] };
}

export function addRef(folder: CaseFolder, ref: { kind: TimelineKind; id: string }): CaseFolder {
  if (folder.refs.some((item) => item.kind === ref.kind && item.id === ref.id)) return folder;
  return { ...folder, refs: [...folder.refs, ref] };
}

export function snapshotFolder(
  folder: CaseFolder,
  items: TimelineItem[],
  trend: { date: string; weightKg: number | null }[]
): FolderSnapshot {
  const entries = folder.refs
    .map((ref) => items.find((item) => item.id === ref.id))
    .filter((item): item is TimelineItem => Boolean(item))
    .map((item) => ({ id: item.id, at: item.at, title: item.title, detail: item.detail, alert: item.alert, photoRef: item.photoRef }));
  return { name: folder.name, status: folder.status, entries, trend };
}
