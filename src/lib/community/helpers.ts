import { filterOwnerText } from "../ai/safety.ts";

export const DEFAULT_QUICK_REPLIES = [
  "建議盡快到院",
  "請補拍照片或影片",
  "請提供體重與進食狀況",
  "回診時再一起看",
  "目前先觀察，有變化再告訴我",
  "已收到，看診空檔回覆",
];

export const PUBLIC_QUICK_REPLIES = [
  "這是一般經驗，不能代替看診。",
  "建議盡快就醫，不要只等留言。",
  "請不要在公開版貼電話、地址或檢驗報告。",
];

export const DRAFT_LABEL = "AI 草稿，請修改後再送出";

/** 把常用句放進輸入框，不送出。 */
export function insertIntoDraft(draft: string, piece: string): string {
  const extra = piece.trim();
  if (!extra) return draft;
  const base = draft.trim();
  return base ? `${base}\n${extra}` : extra;
}

export function composeQuestion(input: {
  species: string;
  age: string;
  onset: string;
  symptoms: string[];
  note: string;
}): string {
  const lines = [
    input.species ? `物種：${input.species}` : "",
    input.age ? `年齡：${input.age}` : "",
    input.onset ? `開始時間：${input.onset}` : "",
    input.symptoms.length ? `主要狀況：${input.symptoms.join("、")}` : "",
    input.note.trim() ? `補充：${input.note.trim()}` : "",
  ].filter(Boolean);
  return lines.join("\n");
}

export function draftPrompt(input: { petSummary: string; transcript: string }): string {
  return `你是獸醫診所的回覆草稿助手。依對話寫一段給飼主的短回覆，最多 4 行，有禮貌，用繁體中文。
不要下診斷，不要寫病名，不要寫藥名或劑量，不要叫飼主自行用藥。
這只是草稿，獸醫師會自己改完才送出。不要寫「已替你送出」。
只回 JSON：{"text":"..."}
毛孩摘要：${input.petSummary || "（沒有）"}
對話：${input.transcript || "（沒有）"}`;
}

/** 草稿也要經過飼主可見的過濾。空的代表不能用。 */
export function prepareDraft(raw: string): { text: string; stripped: boolean } {
  const filtered = filterOwnerText(raw);
  if (!filtered.text || filtered.text.startsWith("這段不能顯示")) return { text: "", stripped: true };
  return { text: filtered.text, stripped: filtered.stripped };
}

export interface InboxSortItem {
  id: string;
  unread: number;
  urgent: boolean;
  waitingMs: number;
}

/** 紅燈關鍵字置頂，其次未讀，再依等候時間。 */
export function sortInbox<T extends InboxSortItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    const aUnread = a.unread > 0;
    const bUnread = b.unread > 0;
    if (aUnread !== bUnread) return aUnread ? -1 : 1;
    return b.waitingMs - a.waitingMs;
  });
}

export interface QueueItem {
  localId: string;
  kind: "chat" | "board" | "reply";
  payload: Record<string, unknown>;
}

export interface TinyStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const QUEUE_KEY = "paw-relay-outbox";

export function readQueue(store: TinyStore): QueueItem[] {
  try {
    const parsed = JSON.parse(store.getItem(QUEUE_KEY) || "[]") as QueueItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueue(store: TinyStore, item: QueueItem): QueueItem[] {
  const next = [...readQueue(store), item];
  store.setItem(QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function dropQueued(store: TinyStore, localId: string): QueueItem[] {
  const next = readQueue(store).filter((item) => item.localId !== localId);
  store.setItem(QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function speechSupported(scope: { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown } | null): boolean {
  if (!scope) return false;
  return Boolean(scope.SpeechRecognition || scope.webkitSpeechRecognition);
}
