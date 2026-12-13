import { flagCriticals } from "../triage.ts";
import type { ParsedDocument, ParsedRecord } from "../parseDocument.ts";
import { catalogForPrompt } from "./catalog.ts";
import { messageForGeminiHttp } from "./httpMessage.ts";
import { GEMINI_MODEL } from "./model.ts";
import { finalizeSymptomMatch } from "./match.ts";
import { acceptPhotoTicks } from "./photoTicks.ts";
import { filterOwnerText, keepStructuredField, tightenPlainSummary } from "./safety.ts";
import type { AiProvider, PhotoRead, SummaryInput } from "./types.ts";

export { GEMINI_MODEL, messageForGeminiHttp };

import { getStoredGeminiKey } from "./smartClient.ts";

const FALLBACK = "AI 暫時不能用，已自動切換為本機臨床規則輔助。";

async function geminiText(prompt: string, image?: { mime: string; data: string }): Promise<string> {
  const parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> = [];
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.data } });
  parts.push({ text: prompt });
  const payload = JSON.stringify({
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
  });

  const localKey = getStoredGeminiKey();
  if (localKey) {
    try {
      const directRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(localKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        }
      );
      if (directRes.ok) {
        const directBody = (await directRes.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        return directBody.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
      }
    } catch {
      // Fall through to /api/ai
    }
  }

  let response: Response;
  try {
    response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
  } catch {
    throw new Error(FALLBACK);
  }
  if (!response.ok) {
    let message = messageForGeminiHttp(response.status) || FALLBACK;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // 沒有 JSON 就用上面的白話。
    }
    throw new Error(message);
  }
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
}

function readJson(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("AI 沒有回傳可讀的內容");
  return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
}

function imageParts(dataUrl: string): { mime: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error("這張圖無法送給 AI");
  return { mime: match[1], data: match[2] };
}

export const SYMPTOM_PROMPT = `你是寵物緊急清單的對題助手。飼主會再確認打勾，所以說得通的紅燈寧可勾上，不要漏。
一句話裡若又喘又躺著不太動，要同時回 R01 和 R02，不要只回一個，也不要重複。
只回 JSON：{"ruleIds":["R01","R02"],"toxinIds":[]}
題號必須來自下面清單。不要寫病名，不要寫藥，不要解釋。

例子：
飼主：我家貓一直喘，嘴巴張開，躺著不太動
{"ruleIds":["R01","R02"],"toxinIds":[]}
飼主：牠一直喘、躺著不動，叫牠也沒什麼反應
{"ruleIds":["R01","R02"],"toxinIds":[]}
飼主：公貓一直蹲砂盆，尿不出來
{"ruleIds":["R04"],"toxinIds":[]}
飼主：可能舔到百合
{"ruleIds":["R09"],"toxinIds":["TX-LILY"]}

清單：
${catalogForPrompt()}`;

const PHOTO_TICK_PROMPT = `看這張寵物狀況照。只勾下面清單裡、照片上看得到的題號，例如流血、傷口、腫、牙齦顏色、嘔吐物或糞便的樣子、姿勢、誤食包裝。
呼吸費力、精神、叫不醒這類看不出來的不要猜。
不要寫病名，不要寫藥，不要下診斷。caption 只寫看到的外觀，沒有就留空。
只回 JSON：{"ruleIds":[],"toxinIds":[],"caption":""}
${catalogForPrompt()}`;

const PHOTO_PROMPT = `讀這張寵物醫療文件（可能是藥袋、檢驗報告、疫苗本，含手寫）。
只回 JSON，不要病名，不要藥名，不要用法劑量。若圖上有病名或藥，把 hidClinical 設為 true，不要把它們寫進任何欄位。
{"clinic":"","owner":"","animal":"","petName":"","weightKg":"","visitDate":"","hidClinical":false,"labs":[{"code":"K","name":"鉀","value":7.2,"unit":"mmol/L"}],"records":[{"kind":"vaccine","label":"狂犬病疫苗","date":"2026-01-15"}]}
labs 的 code 用 GLU BUN CREA NA K CL CA HCT HGB WBC PLT KET ALT。records.kind 只准 vaccine、deworm、flea、heartworm。沒有的欄位留空陣列或空字串。`;

export function geminiProvider(): AiProvider {
  return {
    id: "gemini",
    label: "Gemini",
    async matchSymptoms(text: string) {
      const raw = await geminiText(`${SYMPTOM_PROMPT}\n飼主的話：${text.slice(0, 800)}`);
      const json = readJson(raw);
      const matched = finalizeSymptomMatch(text, json.ruleIds, json.toxinIds);
      return { ...matched, source: "gemini" };
    },
    async matchPhoto(dataUrl: string) {
      const raw = await geminiText(PHOTO_TICK_PROMPT, imageParts(dataUrl));
      const json = readJson(raw);
      return { ...acceptPhotoTicks(json), source: "gemini" as const };
    },
    async readPhoto(dataUrl: string): Promise<PhotoRead> {
      const raw = await geminiText(PHOTO_PROMPT, imageParts(dataUrl));
      const json = readJson(raw);
      const labs = Array.isArray(json.labs)
        ? json.labs
            .map((item) => {
              const row = item as { code?: string; name?: string; value?: number; unit?: string };
              return {
                code: String(row.code || "").toUpperCase(),
                name: String(row.name || row.code || ""),
                value: Number(row.value),
                unit: String(row.unit || ""),
              };
            })
            .filter((row) => row.code && !Number.isNaN(row.value))
        : [];
      const critical = new Set(flagCriticals(labs).map((item) => item.code));
      const records = Array.isArray(json.records)
        ? json.records
            .map((item) => {
              const row = item as { kind?: string; label?: string; date?: string };
              const kind: ParsedRecord["kind"] =
                row.kind === "deworm" || row.kind === "flea" || row.kind === "heartworm" ? row.kind : "vaccine";
              return { kind, label: keepStructuredField(String(row.label || "")) || kind, date: String(row.date || "") };
            })
            .filter((row) => row.date)
        : [];
      const animal = keepStructuredField(String(json.animal || ""));
      const clinic = keepStructuredField(String(json.clinic || ""));
      const owner = keepStructuredField(String(json.owner || ""));
      const petName = keepStructuredField(String(json.petName || ""));
      const weightKg = keepStructuredField(String(json.weightKg || ""));
      const visitDate = keepStructuredField(String(json.visitDate || ""));
      const document: ParsedDocument = {
        rawText: "",
        redactedText: "由 Gemini 讀出的欄位。病名和用藥沒有放入。",
        medbag:
          clinic || owner || animal || weightKg
            ? {
                clinic,
                owner,
                animal,
                petName,
                weightKg,
                visitDate,
                hidClinicalText: Boolean(json.hidClinical),
              }
            : null,
        labs: labs.map((row) => ({ ...row, critical: critical.has(row.code) })),
        records,
      };
      return { document, source: "gemini" };
    },
    async previsitSummary(input: SummaryInput) {
      const prompt = `把下面資料寫成給獸醫的短整理，最多 6 行。只寫觀察到的事、題號和數字。不要下診斷，不要寫病名，不要寫藥或劑量。用繁體中文。回 JSON：{"text":"..."}
物種：${input.speciesLabel}
燈號由規則決定，你不能改：${input.levelLabel}
飼主的話：${input.story || "（沒有）"}
點到的題：${input.triggers.map((item) => `${item.id} ${item.text}`).join("；") || "（沒有）"}
數字：${input.labs.map((lab) => `${lab.name} ${lab.value} ${lab.unit}`).join("、") || "（沒有）"}
預防紀錄：${input.records.join("、") || "（沒有）"}`;
      const json = readJson(await geminiText(prompt));
      return { ...filterOwnerText(String(json.text || "")), source: "gemini" };
    },
    async plainOwnerSummary(vetText: string, petName = "") {
      const prompt = `把獸醫原文改成飼主看得懂的短文，最多 6 行。
只用原文裡出現的名字。原文沒有名字就用「牠」，不要自己取英文名或新名字。
不要加入原文沒有的建議、觀察或提醒。
拿掉病名、診斷和用藥劑量。用繁體中文。回 JSON：{"text":"..."}
毛孩名字：${petName || "（原文沒有就不要寫名字）"}
獸醫原文：${vetText.slice(0, 1200)}`;
      const json = readJson(await geminiText(prompt));
      return { ...tightenPlainSummary(String(json.text || ""), vetText, petName), source: "gemini" };
    },
  };
}
