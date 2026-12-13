import { DAILY_RESPONSE_SCHEMA } from "../daily/model.ts";
import { messageForGeminiHttp } from "./httpMessage.ts";
import { GEMINI_MODEL } from "./model.ts";

export const MAX_BODY_BYTES = 12 * 1024 * 1024;
const LIMIT = 30;
const WINDOW_MS = 60_000;
const FALLBACK = "AI 暫時不能用，請直接點清單。";
const TOO_BIG = "檔案太大，這次沒有用 AI。";
const BUSY = "AI 暫時太多人用，請直接點清單。";

const hits = new Map<string, { count: number; reset: number }>();

function json(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export function clientIpFromHeaders(headers: Headers, fallback = "unknown"): string {
  const cf = headers.get("cf-connecting-ip");
  if (cf?.trim()) return cf.trim();
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded?.trim()) return forwarded.split(",")[0].trim();
  return fallback;
}

function limited(ip: string): boolean {
  const now = Date.now();
  const row = hits.get(ip);
  if (!row || now > row.reset) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  row.count += 1;
  return row.count > LIMIT;
}

/** 大小、來源、頻率、金鑰。通過才讀 body。金鑰不寫進回應。 */
export function rejectAiEarly(headers: Headers, ip: string, apiKey: string): Response | null {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return json(403, FALLBACK);
  if (limited(ip)) return json(429, BUSY);
  if (!apiKey.trim()) return json(503, FALLBACK);
  const declared = Number(headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return json(413, TOO_BIG);
  return null;
}

export async function readBodyLimited(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw Object.assign(new Error("too big"), { status: 413 });
    }
    chunks.push(value);
  }
  const total = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    total.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(total);
}

export interface ForwardOptions {
  apiKey: string;
  upstream?: string;
  fetchImpl?: typeof fetch;
}

const RETRY_STATUSES = new Set([429, 500, 503]);
const MAX_ATTEMPTS = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function contentText(contents: unknown): string {
  if (!Array.isArray(contents)) return "";
  return contents
    .map((item) => {
      const parts = (item as { parts?: { text?: string }[] }).parts;
      return Array.isArray(parts) ? parts.map((part) => part.text || "").join("\n") : "";
    })
    .join("\n");
}

/** Daily assessments ask Gemini for the level/text object. Other calls keep their own shape. */
export function generationForUpstream(contents: unknown, generationConfig: unknown): Record<string, unknown> {
  const config =
    generationConfig && typeof generationConfig === "object" ? { ...(generationConfig as Record<string, unknown>) } : {};
  const text = contentText(contents);
  const daily = text.includes("只回 JSON") && text.includes("watch|recheck|triage");
  if (!daily) return config;
  return {
    ...config,
    responseMimeType: "application/json",
    responseSchema: DAILY_RESPONSE_SCHEMA,
  };
}

export async function forwardAi(raw: string, options: ForwardOptions): Promise<Response> {
  let payload: { contents?: unknown; generationConfig?: unknown };
  try {
    payload = JSON.parse(raw) as { contents?: unknown; generationConfig?: unknown };
  } catch {
    return json(400, FALLBACK);
  }
  if (!Array.isArray(payload.contents)) return json(400, FALLBACK);
  const base = (options.upstream || "https://generativelanguage.googleapis.com").replace(/\/$/, "");
  const apiKey = options.apiKey.trim();
  const url = `${base}/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const call = options.fetchImpl || fetch;
  let upstream: Response | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      upstream = await call(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: payload.contents,
          generationConfig: generationForUpstream(payload.contents, payload.generationConfig),
        }),
      });
    } catch {
      return json(502, FALLBACK);
    }
    if (upstream.ok || !RETRY_STATUSES.has(upstream.status) || attempt === MAX_ATTEMPTS) break;
    console.warn(`gemini http ${upstream.status}`);
    await upstream.text().catch(() => undefined);
    await sleep(200 * attempt);
  }
  if (!upstream) return json(502, FALLBACK);
  const text = await upstream.text();
  if (!upstream.ok) {
    if (RETRY_STATUSES.has(upstream.status)) console.warn(`gemini http ${upstream.status}`);
    return json(upstream.status, messageForGeminiHttp(upstream.status) || FALLBACK);
  }
  return new Response(text, {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function proxyAiRequest(request: Request, options: ForwardOptions & { ip: string }): Promise<Response> {
  const early = rejectAiEarly(request.headers, options.ip, options.apiKey);
  if (early) return early;
  let raw = "";
  try {
    raw = await readBodyLimited(request);
  } catch (error) {
    const status = (error as { status?: number }).status === 413 ? 413 : 400;
    return json(status, status === 413 ? TOO_BIG : FALLBACK);
  }
  return forwardAi(raw, options);
}
