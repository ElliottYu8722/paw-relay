import {
  ATOMIC_VITAL_QUESTIONS,
  CATEGORY_LABELS,
  detectCategories,
  getMultiCategoryQuestions,
  type TriageCategory,
  type VitalSignsSelection,
} from "../triageEngine.ts";
import type { PetProfile, SoapHandover, TriageLevel } from "../../types/pet.ts";
import { filterOwnerText } from "./safety.ts";
import { tryCallGeminiJson } from "./smartClient.ts";

export interface AiFollowUpQuestion {
  id: string;
  question: string;
  reason: string;
  options: string[];
}

export interface AiFollowUpAnswer {
  question: string;
  answer: string;
}

export interface AiTriageExtraction {
  source: "gemini" | "rule_fallback";
  categories: TriageCategory[];
  extractedSymptoms: string[];
  onsetTimeline: string;
  missingInfo: string[];
  followUpQuestions: AiFollowUpQuestion[];
  precheckedAnswers: Record<string, string[]>;
  precheckedVitals: Partial<VitalSignsSelection>;
  fallbackNotice?: string;
}

export interface AiHandoverSummaryResult {
  summary: string;
  preVisitReminders: string[];
  source: "gemini" | "rule_fallback";
  /** Always equals the immutable rule-engine level; AI can NEVER downgrade it. */
  lockedLevel: TriageLevel;
}

export type JsonAiCaller = (prompt: string) => Promise<Record<string, unknown> | null>;

const VALID_CATEGORIES = new Set<TriageCategory>(Object.keys(CATEGORY_LABELS) as TriageCategory[]);

/** Extra pre-visit veterinary DDx / Rx terms blocked on top of `filterOwnerText` before a vet exam. */
const EXTRA_PREVISIT_BLOCKED_TERMS = [
  "肺水腫",
  "心衰竭",
  "鬱血性心衰竭",
  "肥厚性心肌病",
  "心肌病",
  "急性腎損傷",
  "慢性腎病",
  "貓下泌尿道症候群",
  "椎間盤突出",
  "腦膜炎",
  "胃翻轉",
  "氣胸",
  "血胸",
  "HCM",
  "CHF",
  "FLUTD",
  "IVDD",
  "GDV",
  "AKI",
  "CKD",
  "ATE",
  "Pimobendan",
  "Furosemide",
  "Prednisolone",
  "Meloxicam",
  "Gabapentin",
  "Maropitant",
  "Cerenia",
  "Metronidazole",
  "Enrofloxacin",
  "Doxycycline",
  "Clopidogrel",
  "Atenolol",
  "類固醇",
  "利尿劑",
  "強心藥",
  "抗生素",
  "止痛藥",
];

const RED_DOWNGRADE_PATTERNS = [
  /不用急診|不需急診|不需要急診/,
  /先在家觀察即可|先觀察就好|看起來不嚴重|不算緊急|無須立即就醫/,
  /改為綠燈|降為綠燈|降為黃燈|屬於綠燈/,
];

/**
 * Strips any leaked DDx/Rx terms from pre-visit owner-facing AI text.
 * Returns empty string if the text becomes meaningless after sanitization.
 */
export function sanitizePreVisitOwnerText(raw: string): string {
  let cleaned = (raw || "").trim();
  if (!cleaned) return "";
  for (const term of EXTRA_PREVISIT_BLOCKED_TERMS) {
    cleaned = cleaned.replace(new RegExp(escapeRegex(term), "gi"), "");
  }
  const filtered = filterOwnerText(cleaned);
  if (filtered.text.startsWith("這段不能顯示")) return "";
  return filtered.text.trim();
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeShortLine(raw: unknown, maxLen = 120): string {
  if (typeof raw !== "string") return "";
  const safe = sanitizePreVisitOwnerText(raw).replace(/\s+/g, " ").trim();
  if (!safe || safe.length < 2) return "";
  return safe.slice(0, maxLen);
}

/** Deterministic local timeline extraction for fallback mode. */
export function extractTimelineHeuristic(text: string): string {
  const clean = text.trim();
  if (!clean) return "尚未說明開始時間";
  const match = clean.match(
    /(剛剛|剛才|半夜\s*\d{0,2}[點:：]?\d{0,2}|凌晨\s*\d{0,2}[點:：]?\d{0,2}|昨晚|今天早上|今天中午|今天下午|今天晚上|昨天|前天|約?\s*\d+\s*(?:分鐘|小時|個小時|天)前?|持續\s*\d+\s*(?:分鐘|小時|天))/
  );
  return match ? `飼主敘述提及：${match[1]}` : "飼主敘述未明確提及開始時間（請於檢核確認）";
}

/** Deterministic local missing-info hints for fallback mode. */
function detectLocalMissingInfo(text: string): string[] {
  const missing: string[] = [];
  if (!/(剛剛|剛才|分鐘|小時|天|凌晨|半夜|昨晚|今天|昨天|\d{1,2}[:：]\d{2})/.test(text)) {
    missing.push("異常開始的時間點與持續多久");
  }
  if (!/(牙齦|舌頭|黏膜|粉紅|蒼白|發白|發紫|發紺)/.test(text)) {
    missing.push("牙齦／舌頭顏色（粉紅、偏白或發紫）");
  }
  if (!/(呼吸|喘|張口|胸腹|平穩)/.test(text)) {
    missing.push("安靜時的呼吸費力程度與起伏狀態");
  }
  return missing.slice(0, 3);
}

/**
 * Builds the Gemini prompt for Step 1 -> Step 2 structured clinical complaint extraction.
 * Instructs Gemini to extract symptoms, timeline, missing info, 1-2 clarifying follow-up questions,
 * and candidate pre-checked Step 2 options strictly from the rule catalog.
 */
export function buildTriageExtractionPrompt(pet: PetProfile, complaintText: string): string {
  const ruleCategories = detectCategories(complaintText);
  const candidateQuestions = getMultiCategoryQuestions(ruleCategories, pet);

  const categoryCatalog = (Object.keys(CATEGORY_LABELS) as TriageCategory[])
    .filter((k) => k !== "general")
    .map((k) => `- ${k}: ${CATEGORY_LABELS[k]}`)
    .join("\n");

  const questionCatalog = candidateQuestions
    .map(
      (q) =>
        `- questionId="${q.id}" (${q.question}): ${q.options.map((o) => `"${o.value}"`).join(" | ")}`
    )
    .join("\n");

  const vitalCatalog = ATOMIC_VITAL_QUESTIONS.map(
    (vq) => `- ${vq.key}: ${vq.options.map((o) => `"${o.value}"`).join(" | ")}`
  ).join("\n");

  return `你是動物急診檢傷前的「語意拆解與資訊補齊助手」（非診斷工具）。
請閱讀飼主用口語描述的毛孩狀況，整理成結構化資料供飼主於下一步核對，並針對「敘述裡還沒講清楚、但急診檢傷最關鍵的資訊」提出 1～2 題簡短追問。

【絕對安全規則】
1. 嚴禁猜測或輸出任何疾病診斷名（例如心臟病、肺水腫、尿道阻塞、胰臟炎、腎衰竭、中毒等），也嚴禁輸出任何藥名或用藥劑量。
2. 你不能決定或調降紅／黃／綠緊急燈號（燈號由系統臨床規則鎖定）。
3. precheckedAnswers 與 precheckedVitals 只能填寫下方清單中「完全一致的 value 字串」，且只勾選飼主原文明確提到的項目；沒提到的不要亂猜。
4. followUpQuestions 最多 2 題，每題附 3～4 個飼主肉眼就能回答的白話選項。
5. 只回傳純 JSON，繁體中文。

毛孩背景：${pet.name}（${pet.species === "cat" ? "貓" : pet.species === "dog" ? "犬" : pet.species}／${pet.breed || "米克斯"}／${pet.ageYears}歲／${pet.sex === "male" ? "公" : "母"}／${pet.weightKg}kg；既有背景：${pet.chronicConditions.join("、") || "無"}）
飼主描述：${complaintText.slice(0, 900)}

可用系統分類 categories：
${categoryCatalog}

檢核題目 precheckedAnswers 可用鍵值：
${questionCatalog}

基礎生命徵象 precheckedVitals 可用鍵值：
${vitalCatalog}

請回傳以下 JSON 格式：
{
  "categories": ["respiratory"],
  "extractedSymptoms": ["張口呼吸", "腹部用力起伏"],
  "onsetTimeline": "半夜 01:00 起突發",
  "missingInfo": ["牙齦顏色是否粉紅或偏白", "目前持續時間"],
  "followUpQuestions": [
    {
      "id": "ai_fq_1",
      "question": "現在翻開嘴唇看牙齦或舌頭，顏色看起來偏哪一種？",
      "reason": "協助獸醫評估循環與含氧狀態",
      "options": ["粉紅正常", "明顯偏白／蒼白", "偏藍紫／灰暗", "目前不方便查看"]
    }
  ],
  "precheckedAnswers": {},
  "precheckedVitals": {}
}`;
}

export const MAX_AI_EXTRA_CATEGORIES = 2;

/**
 * Validates and sanitizes raw AI JSON against the deterministic rule catalog and safety filter.
 * Ensures:
 * - Rule-detected categories ALWAYS come first and are NEVER evicted or sliced away by AI.
 * - Extra categories added by AI beyond rule categories are capped (`MAX_AI_EXTRA_CATEGORIES`)
 *   so hallucinated categories cannot flood Step 2 or displace critical rule checks.
 * - Pre-checked answer IDs and vital values strictly match `triageEngine.ts`.
 * - Zero disease names or drug names leak into owner-facing text.
 */
export function sanitizeAiTriageExtraction(
  raw: Record<string, unknown>,
  pet: PetProfile,
  complaintText: string
): AiTriageExtraction {
  const ruleCategories = detectCategories(complaintText);

  const aiCategories = Array.isArray(raw.categories)
    ? raw.categories.filter(
        (c): c is TriageCategory => typeof c === "string" && VALID_CATEGORIES.has(c as TriageCategory)
      )
    : [];

  // 1. Always preserve ALL non-general rule-detected categories first (never sliced!)
  const preservedRuleCategories: TriageCategory[] = [];
  const seen = new Set<TriageCategory>();
  for (const c of ruleCategories) {
    if (c !== "general" && !seen.has(c)) {
      seen.add(c);
      preservedRuleCategories.push(c);
    }
  }

  // 2. Append only a bounded number of additional AI categories beyond rule categories
  const maxExtras = preservedRuleCategories.length > 0 ? MAX_AI_EXTRA_CATEGORIES : 3;
  const aiExtraCategories: TriageCategory[] = [];
  for (const c of aiCategories) {
    if (c !== "general" && !seen.has(c)) {
      seen.add(c);
      aiExtraCategories.push(c);
      if (aiExtraCategories.length >= maxExtras) break;
    }
  }

  const finalCategories: TriageCategory[] =
    preservedRuleCategories.length > 0 || aiExtraCategories.length > 0
      ? [...preservedRuleCategories, ...aiExtraCategories]
      : ["general"];

  // Whitelist precheckedAnswers against exact real questions for finalCategories
  const realQuestions = getMultiCategoryQuestions(finalCategories, pet);
  const questionMap = new Map(realQuestions.map((q) => [q.id, new Set(q.options.map((o) => o.value))]));
  const precheckedAnswers: Record<string, string[]> = {};
  if (raw.precheckedAnswers && typeof raw.precheckedAnswers === "object" && !Array.isArray(raw.precheckedAnswers)) {
    for (const [qId, vals] of Object.entries(raw.precheckedAnswers as Record<string, unknown>)) {
      const allowedValues = questionMap.get(qId);
      if (!allowedValues) continue;
      const list = Array.isArray(vals) ? vals : typeof vals === "string" ? [vals] : [];
      const valid = Array.from(
        new Set(list.filter((v): v is string => typeof v === "string" && allowedValues.has(v)))
      );
      if (valid.length > 0) precheckedAnswers[qId] = valid;
    }
  }

  // Whitelist precheckedVitals against exact ATOMIC_VITAL_QUESTIONS
  const vitalMap = new Map(
    ATOMIC_VITAL_QUESTIONS.map((vq) => [vq.key, new Set(vq.options.map((o) => o.value))])
  );
  const precheckedVitals: Partial<VitalSignsSelection> = {};
  if (raw.precheckedVitals && typeof raw.precheckedVitals === "object" && !Array.isArray(raw.precheckedVitals)) {
    for (const [k, vals] of Object.entries(raw.precheckedVitals as Record<string, unknown>)) {
      const key = k as keyof VitalSignsSelection;
      const allowedValues = vitalMap.get(key);
      if (!allowedValues) continue;
      const list = Array.isArray(vals) ? vals : typeof vals === "string" ? [vals] : [];
      const valid = Array.from(
        new Set(list.filter((v): v is string => typeof v === "string" && allowedValues.has(v)))
      );
      if (valid.length > 0) precheckedVitals[key] = valid;
    }
  }

  // Sanitize extracted symptoms, timeline, missing info, and 1-2 follow-up questions
  const extractedSymptoms = Array.isArray(raw.extractedSymptoms)
    ? Array.from(
        new Set(
          raw.extractedSymptoms
            .map((item) => sanitizeShortLine(item, 60))
            .filter(Boolean)
        )
      ).slice(0, 6)
    : [];

  const onsetTimeline =
    sanitizeShortLine(raw.onsetTimeline, 100) || extractTimelineHeuristic(complaintText);

  const missingInfo = Array.isArray(raw.missingInfo)
    ? Array.from(
        new Set(
          raw.missingInfo
            .map((item) => sanitizeShortLine(item, 80))
            .filter(Boolean)
        )
      ).slice(0, 4)
    : detectLocalMissingInfo(complaintText);

  const followUpQuestions: AiFollowUpQuestion[] = [];
  if (Array.isArray(raw.followUpQuestions)) {
    for (let i = 0; i < raw.followUpQuestions.length && followUpQuestions.length < 2; i += 1) {
      const item = raw.followUpQuestions[i];
      if (!item || typeof item !== "object") continue;
      const row = item as { id?: unknown; question?: unknown; reason?: unknown; options?: unknown };
      const question = sanitizeShortLine(row.question, 100);
      if (!question) continue;
      const reason = sanitizeShortLine(row.reason, 80) || "補齊急診檢傷關鍵資訊";
      const options = Array.isArray(row.options)
        ? Array.from(
            new Set(
              row.options
                .map((opt) => sanitizeShortLine(opt, 48))
                .filter(Boolean)
            )
          ).slice(0, 4)
        : [];
      followUpQuestions.push({
        id:
          typeof row.id === "string" && /^[a-zA-Z0-9_-]{2,24}$/.test(row.id)
            ? row.id
            : `ai_fq_${followUpQuestions.length + 1}`,
        question,
        reason,
        options: options.length >= 2 ? options : ["有觀察到", "沒有觀察到", "目前不確定"],
      });
    }
  }

  return {
    source: "gemini",
    categories: finalCategories,
    extractedSymptoms,
    onsetTimeline,
    missingInfo,
    followUpQuestions,
    precheckedAnswers,
    precheckedVitals,
  };
}

export function buildLocalFallbackExtraction(
  complaintText: string,
  reasonNotice = "AI 暫時無法連線，已自動切回本機快速檢核清單（緊急燈號仍由臨床規則完整把關）。"
): AiTriageExtraction {
  const categories = detectCategories(complaintText);
  return {
    source: "rule_fallback",
    categories,
    extractedSymptoms: [],
    onsetTimeline: extractTimelineHeuristic(complaintText),
    missingInfo: detectLocalMissingInfo(complaintText),
    followUpQuestions: [],
    precheckedAnswers: {},
    precheckedVitals: {},
    fallbackNotice: reasonNotice,
  };
}

/**
 * Step 1 -> Step 2 AI Triage Assistant.
 * Calls Gemini via `/api/ai` (or stored key) and falls back cleanly to local deterministic rules on any failure.
 */
export async function analyzeComplaintWithAi(
  input: {
    pet: PetProfile;
    complaintText: string;
    otherNote?: string;
  },
  callJsonImpl: JsonAiCaller = (prompt) => tryCallGeminiJson(prompt, 9_000)
): Promise<AiTriageExtraction> {
  const combined = `${input.complaintText || ""} ${input.otherNote || ""}`.trim();
  if (!combined) {
    return buildLocalFallbackExtraction("", "請先輸入毛孩狀況或點選常見症狀。");
  }

  try {
    const prompt = buildTriageExtractionPrompt(input.pet, combined);
    const json = await callJsonImpl(prompt);
    if (!json) {
      return buildLocalFallbackExtraction(combined);
    }
    return sanitizeAiTriageExtraction(json, input.pet, combined);
  } catch {
    return buildLocalFallbackExtraction(combined);
  }
}

export function buildLocalFallbackHandoverSummary(input: {
  pet: PetProfile;
  handover: SoapHandover;
  followUpAnswers?: AiFollowUpAnswer[];
  onsetTimeline?: string;
}): AiHandoverSummaryResult {
  const { pet, handover, followUpAnswers = [], onsetTimeline } = input;
  const levelLabel =
    handover.level === "red"
      ? "紅燈（立即就醫）"
      : handover.level === "amber"
      ? "黃燈（盡速門診／電聯）"
      : "綠燈（居家觀察）";

  const lines: string[] = [
    `• 分級鎖定：${levelLabel}｜${pet.name}（${pet.species === "cat" ? "貓" : "犬"} ${pet.ageYears}歲 ${pet.weightKg}kg）`,
    `• 主訴與時間軸：${onsetTimeline ? `${onsetTimeline}；` : ""}${handover.chiefComplaintTimeline}`,
  ];
  const topObs = handover.keyObservations.slice(1, 5);
  if (topObs.length > 0) {
    lines.push(`• 確認檢核重點：${topObs.join("；")}`);
  }
  if (followUpAnswers.length > 0) {
    lines.push(
      `• 補問補充：${followUpAnswers.map((qa) => `${qa.question}→${qa.answer}`).join("；")}`
    );
  }
  const safeLines = lines
    .map((line) => sanitizePreVisitOwnerText(line))
    .filter(Boolean);

  return {
    summary: safeLines.join("\n") || lines.join("\n"),
    preVisitReminders: handover.firstAidWarnings?.slice(0, 2) || [
      "出發前可先電聯確認急診收治狀況，並拍下現場異常表現或嘔吐／排泄物供醫師參考。",
    ],
    source: "rule_fallback",
    lockedLevel: handover.level,
  };
}

/**
 * Step 2 -> Step 3 AI Structured 30-Second Handover Summarizer.
 * STRICT SAFETY INVARIANT:
 * - `handover.level` is locked by `evaluateTriageRuleEngine` BEFORE this runs and is NEVER downgraded.
 * - All AI output passes DDx/Rx stripping + anti-downgrade verification; violations fall back safely.
 */
export async function generateAiHandoverSummary(
  input: {
    pet: PetProfile;
    handover: SoapHandover;
    followUpAnswers?: AiFollowUpAnswer[];
    onsetTimeline?: string;
  },
  callJsonImpl: JsonAiCaller = (prompt) => tryCallGeminiJson(prompt, 9_000)
): Promise<AiHandoverSummaryResult> {
  const { pet, handover, followUpAnswers = [], onsetTimeline } = input;
  const levelLabel =
    handover.level === "red"
      ? "紅燈（立即急診，AI 嚴禁降級或建議延後就醫）"
      : handover.level === "amber"
      ? "黃燈（盡速今日就診或電聯，AI 嚴禁降級）"
      : "綠燈（居家觀察，但必須保留惡化改走紅燈提醒）";

  const prompt = `你是動物急診的「30 秒結構化交接摘要整理助手」。請將以下飼主已確認的客觀觀察，整理成給急診獸醫師 30 秒內可判讀的精簡條列摘要（3～5 行，繁體中文）。

【絕對安全紅線】
1. 緊急燈號已由臨床安全規則鎖定為「${levelLabel}」，你絕對不可調降或反駁此燈號。
2. 嚴禁寫出任何疾病診斷名（DDx）、嚴禁推薦任何藥物名稱或劑量（Rx），只整理飼主客觀觀察、時間軸與授權基線。
3. 只回傳純 JSON：{"summary":"...","preVisitReminders":["...","..."]}

毛孩：${pet.name}（${pet.species === "cat" ? "貓" : "犬"}／${pet.breed || "米克斯"}／${pet.ageYears}歲／${pet.weightKg}kg）
規則鎖定燈號：${handover.level.toUpperCase()}
時間軸：${onsetTimeline || "依主訴"}
主訴：${handover.chiefComplaintTimeline}
飼主確認之檢核項目：${handover.keyObservations.slice(0, 10).join("；")}
補問確認結果：${followUpAnswers.map((qa) => `${qa.question}：${qa.answer}`).join("；") || "無"}
既往病史：${handover.authorizedHistory.chronicConditions.join("、")}
過敏史：${handover.authorizedHistory.allergies.join("、")}`;

  try {
    const json = await callJsonImpl(prompt);
    if (!json || typeof json.summary !== "string") {
      return buildLocalFallbackHandoverSummary(input);
    }
    const rawSummary = json.summary.trim();

    // Anti-downgrade guardrail: if rule engine locked RED, reject any text suggesting "just wait / not urgent"
    if (
      handover.level === "red" &&
      RED_DOWNGRADE_PATTERNS.some((pat) => pat.test(rawSummary))
    ) {
      return buildLocalFallbackHandoverSummary(input);
    }

    const safeSummary = sanitizePreVisitOwnerText(rawSummary);
    if (!safeSummary || safeSummary.length < 12) {
      return buildLocalFallbackHandoverSummary(input);
    }

    const safeReminders = Array.isArray(json.preVisitReminders)
      ? json.preVisitReminders
          .map((item) => sanitizeShortLine(item, 110))
          .filter(
            (line) =>
              Boolean(line) &&
              !(handover.level === "red" && RED_DOWNGRADE_PATTERNS.some((pat) => pat.test(line)))
          )
          .slice(0, 2)
      : [];

    return {
      summary: safeSummary,
      preVisitReminders:
        safeReminders.length > 0
          ? safeReminders
          : handover.firstAidWarnings?.slice(0, 2) || [],
      source: "gemini",
      lockedLevel: handover.level,
    };
  } catch {
    return buildLocalFallbackHandoverSummary(input);
  }
}
