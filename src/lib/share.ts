import LZString from "lz-string";

export interface SharePet {
  name: string;
  species: string;
  sex: "male" | "female" | "unknown";
  neutered: boolean | null;
  ageYears: number | null;
  weightKg: number | null;
  breed?: string;
}

export interface ShareLab {
  code: string;
  name: string;
  value: number;
  unit: string;
  critical?: boolean;
  threshold?: string;
}

export interface SharePayload {
  v: 1;
  kind: "previsit" | "summary" | "note";
  at: string;
  pet?: SharePet;
  level?: "red" | "yellow" | "green";
  complaint?: string;
  triggers?: { id: string; text: string }[];
  labs?: ShareLab[];
  safetyTips?: string[];
  summary?: string;
  aiSummary?: string;
  photoIds?: string[];
  photoNote?: string;
  otherNote?: string;
  dailyNote?: string;
  folder?: {
    name: string;
    status: "open" | "closed";
    entries: { id: string; at: string; title: string; detail: string; alert: boolean; photoRef?: string }[];
    trend: { date: string; weightKg: number | null }[];
  };
  vetName?: string;
  note?: string;
  from?: "owner" | "vet";
}

const MARK = "DJ1.";

export function encodeShare(payload: SharePayload): string {
  return MARK + LZString.compressToEncodedURIComponent(JSON.stringify(payload));
}

export function decodeShare(raw: string): SharePayload | null {
  const text = raw.trim();
  const at = text.indexOf(MARK);
  const body = at >= 0 ? text.slice(at + MARK.length).split(/[\s#]/)[0] : text;
  try {
    const json = LZString.decompressFromEncodedURIComponent(body);
    if (!json) return null;
    const data = JSON.parse(json) as SharePayload;
    if (!data || data.v !== 1 || !data.kind) return null;
    return data;
  } catch {
    return null;
  }
}

export function shareLink(code: string): string {
  const url = new URL(window.location.href);
  url.hash = code;
  return url.toString();
}
