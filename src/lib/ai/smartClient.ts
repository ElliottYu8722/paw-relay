import { GEMINI_MODEL } from "./model.ts";
import { filterOwnerText } from "./safety.ts";

export const LOCAL_AI_KEY_STORAGE = "paw_relay_optional_gemini_key";
export const LOCAL_WORKER_URL_STORAGE = "paw_relay_optional_worker_url";

export function getStoredGeminiKey(): string {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(LOCAL_AI_KEY_STORAGE)?.trim() || "";
}

export function setStoredGeminiKey(key: string): void {
  if (typeof localStorage === "undefined") return;
  const clean = key.trim();
  if (clean) localStorage.setItem(LOCAL_AI_KEY_STORAGE, clean);
  else localStorage.removeItem(LOCAL_AI_KEY_STORAGE);
}

/**
 * Calls Gemini via same-origin /api/ai (when deployed on Cloudflare Workers / Node)
 * OR via optional user-supplied Gemini API key in browser storage (for live GitHub Pages demos),
 * returning null cleanly when offline or unconfigured so deterministic local clinical NLP takes over.
 */
async function callGeminiPartsJson(
  parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }>,
  timeoutMs = 12_000
): Promise<Record<string, unknown> | null> {
  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
  };

  const fetchWithTimeout = async (url: string): Promise<Response> => {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller?.signal,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const localKey = getStoredGeminiKey();
  if (localKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(localKey)}`;
      const res = await fetchWithTimeout(url);
      if (res.ok) {
        const body = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const raw = body.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
        return extractFirstJsonObject(raw);
      }
    } catch {
      // Fall through
    }
  }

  try {
    const res = await fetchWithTimeout("/api/ai");
    if (res.ok) {
      const body = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const raw = body.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
      return extractFirstJsonObject(raw);
    }
  } catch {
    // Static GitHub Pages or offline / timeout -> gracefully return null
  }
  return null;
}

export async function tryCallGeminiJson(
  prompt: string,
  timeoutMs = 12_000
): Promise<Record<string, unknown> | null> {
  return callGeminiPartsJson([{ text: prompt }], timeoutMs);
}

/**
 * Multimodal Gemini Vision helper for structured JSON extraction from photos (e.g. blood test sheets).
 * Automatically uses stored Gemini API key or same-origin /api/ai proxy, failing soft to null when offline.
 */
export async function tryCallGeminiVisionJson(
  prompt: string,
  imageDataUrl: string,
  timeoutMs = 20_000
): Promise<Record<string, unknown> | null> {
  const match = imageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return callGeminiPartsJson(
    [
      { inline_data: { mime_type: match[1], data: match[2] } },
      { text: prompt },
    ],
    timeoutMs
  );
}

function extractFirstJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Generates a warm, owner-friendly post-visit summary from Vet clinical notes & instructions.
 * Uses live Gemini AI when available, with a clean deterministic clinical rewriter fallback
 * so Vet -> Owner Post-Visit Summary works 100% reliably even offline on GitHub Pages!
 */
export async function generateSmartPostVisitSummary(params: {
  petName: string;
  clinicName: string;
  vetName: string;
  chiefComplaint: string;
  clinicalNotes: string;
  careInstructions: string;
  nextFollowUpDate?: string;
}): Promise<{ summary: string; source: "ai" | "local" }> {
  const prompt = `你是動物醫院的診後衛教摘要助手。請根據獸醫師填寫的看診紀錄，整理成給飼主看的「診後溫馨白話摘要」（約 3～5 點條列，繁體中文，語氣專業溫暖、好讀易懂，保留獸醫師交代的居家照護與回診重點，不自行捏造未提及的藥物或劑量）。
只回傳 JSON：{"summary":"..."}
毛孩名字：${params.petName}
看診院所與醫師：${params.clinicName}（${params.vetName}）
本次主訴：${params.chiefComplaint}
臨床檢查與處置摘要：${params.clinicalNotes}
居家照護醫囑：${params.careInstructions}
下次建議回診日：${params.nextFollowUpDate || "依院所通知"}`;

  const aiJson = await tryCallGeminiJson(prompt);
  if (aiJson && typeof aiJson.summary === "string" && aiJson.summary.trim()) {
    return { summary: aiJson.summary.trim(), source: "ai" };
  }

  // High-quality deterministic structured summary fallback (never fails on static Pages!)
  const lines: string[] = [
    `【${params.petName} 今日看診重點與居家照護摘要】`,
    `1. 就診原因：今日因「${params.chiefComplaint.trim() || "門診檢查"}」由 ${params.clinicName} ${params.vetName} 完成診察。`,
  ];
  if (params.clinicalNotes.trim()) {
    lines.push(`2. 診間評估與處置：${params.clinicalNotes.trim()}`);
  }
  if (params.careInstructions.trim()) {
    lines.push(`3. 返家照護重點：${params.careInstructions.trim()}`);
  }
  if (params.nextFollowUpDate) {
    lines.push(`4. 預計回診追蹤：建議於 ${params.nextFollowUpDate} 回診追蹤（若期間出現精神食慾驟降、呼吸急促或持續嘔吐等紅燈狀況，請隨時提前聯繫院所）。`);
  } else {
    lines.push(`4. 居家觀察提醒：返家後請持續於健康日記記錄精神、食慾、飲水尿量與排便評分（Fecal Score），若有異常變化可隨時透過醫病訊息回報。`);
  }
  const safe = filterOwnerText(lines.join("\n"));
  return { summary: safe.text || lines.join("\n"), source: "local" };
}
