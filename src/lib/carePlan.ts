import { localMidnight, readStoredTime } from "./localDate.ts";

export type CareTaskKind = "med" | "watch" | "revisit";

export interface CareTaskDraft {
  kind: CareTaskKind;
  title: string;
  due?: string;
}

export interface CareTask extends CareTaskDraft {
  id: string;
  petId: string;
  createdAt: string;
  doneDates: string[];
}

const MED = /每天|每日|早晚|早上|晚上|給藥|餵|點藥|點眼/;
const WATCH = /觀察|注意|記錄|紀錄/;
const VISIT = /回診|複診/;

/** 只拆獸醫原文，不另外取藥名。 */
export function draftCareTasks(vetText: string): CareTaskDraft[] {
  const lines = vetText
    .split(/\n+|。/)
    .map((line) => line.trim())
    .filter(Boolean);
  const tasks: CareTaskDraft[] = [];
  for (const line of lines) {
    const due = line.match(/20\d{2}-\d{2}-\d{2}/)?.[0];
    if (VISIT.test(line)) tasks.push({ kind: "revisit", title: line.slice(0, 40), due });
    else if (WATCH.test(line)) tasks.push({ kind: "watch", title: line.slice(0, 40) });
    else if (MED.test(line)) tasks.push({ kind: "med", title: line.slice(0, 40) });
  }
  return tasks;
}

export function titleFromVet(title: string, vetText: string): boolean {
  const chunks = title.match(/[\u4e00-\u9fffA-Za-z]{2,}/g) || [];
  if (!chunks.length) return false;
  return chunks.every((chunk) => vetText.includes(chunk));
}

export function acceptTaskDrafts(titles: string[], vetText: string): string[] {
  return titles.map((title) => title.trim()).filter((title) => title && titleFromVet(title, vetText));
}

export function taskCompletion(task: CareTask, today: string): number | null {
  const start = localMidnight(readStoredTime(task.createdAt).date);
  const end = localMidnight(today.slice(0, 10));
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  const days = Math.round((end - start) / 86_400_000) + 1;
  return Math.round((task.doneDates.length / days) * 100);
}
