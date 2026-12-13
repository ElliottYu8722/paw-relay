import { draftPrompt, prepareDraft } from "./helpers.ts";
import { dataUrlBytes } from "./privacy.ts";
import { randomId } from "./engine.ts";

const TOKEN_KEY = "paw-relay-device-token";
const NAME_KEY = "paw-relay-nickname";

export function deviceToken(): string {
  if (typeof localStorage === "undefined") return "";
  const existing = localStorage.getItem(TOKEN_KEY);
  if (existing) return existing;
  const next = randomId(16);
  localStorage.setItem(TOKEN_KEY, next);
  return next;
}

export function nickname(): string {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(NAME_KEY) || "";
}

export function saveNickname(value: string) {
  localStorage.setItem(NAME_KEY, value.trim().slice(0, 24));
}

export async function uploadPhoto(dataUrl: string): Promise<string> {
  const body = await communityApi<{ id: string }>("/api/photos", {
    method: "POST",
    body: JSON.stringify({ image: dataUrl }),
  });
  return body.id;
}

export async function communityApi<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${deviceToken()}`);
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error || "留言暫時不能用。");
  return body;
}

export async function compressImageFile(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image"));
      el.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    let quality = 0.72;
    let data = canvas.toDataURL("image/jpeg", quality);
    while (dataUrlBytes(data) > 500 * 1024 && quality > 0.4) {
      quality -= 0.1;
      data = canvas.toDataURL("image/jpeg", quality);
    }
    return dataUrlBytes(data) > 500 * 1024 ? null : data;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function askDraft(petSummary: string, transcript: string): Promise<{ text: string; unavailable: boolean }> {
  try {
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: draftPrompt({ petSummary, transcript }) }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    });
    if (!response.ok) return { text: "", unavailable: true };
    const body = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: string };
    if (body.error) return { text: "", unavailable: true };
    const raw = body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    let text = raw;
    if (start >= 0 && end > start) {
      text = String((JSON.parse(raw.slice(start, end + 1)) as { text?: string }).text || "");
    }
    const prepared = prepareDraft(text);
    return { text: prepared.text, unavailable: !prepared.text };
  } catch {
    return { text: "", unavailable: true };
  }
}
