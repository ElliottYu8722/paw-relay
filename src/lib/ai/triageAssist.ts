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
 * Deterministic evidence-grounding rules for EVERY pre-checkable option value across
 * `ATOMIC_VITAL_QUESTIONS` and `getDynamicQuestions`.
 *
 * Policy: DEFAULT-DENY. An AI pre-check is kept ONLY IF the owner's actual `complaintText`
 * matches the corresponding evidence pattern. Unmentioned dimensions, "normal/no-pain"
 * assumptions, and "unknown/not-checked" options are strictly blocked so the AI can NEVER
 * fabricate symptoms or silently pollute Step 3 handover observations.
 */
const PRECHECK_EVIDENCE_PATTERNS: Record<string, RegExp> = {
  // === ATOMIC_VITAL_QUESTIONS: mentation ===
  "清醒正常": /清醒|很有精神|精神.{0,3}(正常|很好)|活力.{0,3}(正常|如常)|跑去玩/,
  "明顯焦躁不安": /焦躁|坐立不安|走來走去|躁動|焦慮不安/,
  "精神低落／嗜睡": /精神.{0,3}(差|低|不好|不佳|變差)|沒精神|嗜睡|懶洋洋|有點懶|不太想動|不想動|不太動|趴著不動|躺著不動|無精打采/,
  "極度虛弱／反應遲鈍": /虛弱|反應遲鈍|叫.{0,4}(沒反應|不理|不太理|沒回應|不太回應)|喚.{0,4}不|呆滯|癱軟/,
  "昏迷／意識喪失": /昏迷|昏倒|昏厥|叫不醒|失去意識|沒意識|意識喪失/,

  // === ATOMIC_VITAL_QUESTIONS: breathing ===
  "呼吸平穩": /呼吸.{0,4}(平穩|正常|平順)|沒有喘|沒喘|不喘/,
  "呼吸變快／胸腹起伏變大": /呼吸.{0,4}(快|急促|變快)|喘|胸腹.{0,4}起伏|肚子.{0,4}(用力|起伏)/,
  "張口呼吸": /張口|張嘴|嘴巴張開|開口呼吸/,
  "明顯呼吸費力／伸頸喘氣": /呼吸.{0,4}(費力|困難|吃力)|肚子.{0,4}(大力|用力)|腹部.{0,4}(大力|用力)|伸頸|伸長脖子|喘不過氣|大口喘/,

  // === ATOMIC_VITAL_QUESTIONS: mucousMembrane ===
  "牙齦粉紅正常": /(牙齦|舌頭|黏膜).{0,4}(粉紅|正常)/,
  "牙齦蒼白發白": /(牙齦|舌頭|黏膜).{0,4}(蒼白|發白|很白|偏白)/,
  "黏膜發紫發紺": /發紫|發藍|發紺|紫紺|(牙齦|舌頭|黏膜).{0,4}(紫|藍|灰暗)/,
  "黏膜異常充血或泛黃": /(牙齦|舌頭|黏膜).{0,4}(充血|鮮紅|泛黃|發黃)|黃疸/,

  // === ATOMIC_VITAL_QUESTIONS: painResponse ===
  "無明顯疼痛反應": /沒有痛|沒痛|無痛|不痛|沒有疼痛/,
  "抗拒觸碰特定部位": /不給碰|不讓碰|抗拒觸碰|一摸就|摸.{0,4}(叫|縮|咬)/,
  "低鳴／弓背保護": /低鳴|嗚咽|弓背|護肚|保護腹部|肚子痛|腹痛|舔.{0,3}(下腹|肚子)/,
  "持續劇烈哀嚎痛苦": /哀嚎|慘叫|尖叫|劇痛|痛到叫|一直叫痛/,

  // === ATOMIC_VITAL_QUESTIONS: appetite ===
  "食慾飲水正常": /食慾.{0,3}(正常|很好|如常)|會吃|想吃|討吃|討罐|討零食|喝水吃飯/,
  "食慾減少": /食慾.{0,3}(減|差|變差|低|不好)|胃口.{0,3}(差|不好)|吃很少|少吃|不愛吃/,
  "完全拒食或不喝水": /拒食|完全不吃|都不吃|不吃飯|沒吃飯|不喝水|沒喝水|不吃不喝|吃不下|喝不下/,

  // === duration ===
  "1 小時內": /剛剛|剛才|幾分鐘|十幾分鐘|半小時|三十分鐘|30\s*分鐘|15\s*分鐘|不到.{0,3}小時|剛發生|一小時內|1\s*小時內/,
  "1–6 小時": /(?:[1-6]|一|兩|二|三|四|五|六)\s*(?:個)?小時|半天|從早上到下午/,
  "6–24 小時": /昨晚|昨天|一整天|半天以上|超過\s*6\s*小時|十幾小時/,
  "超過 24 小時": /前天|兩天|三天|幾天|超過\s*24\s*小時|超過一天|\d+\s*天/,

  // === trauma ===
  "車禍高能量撞擊": /車禍|被車撞|擦撞|汽機車|汽車|機車|撞到車/,
  "高處墜樓或重物壓傷": /墜樓|高處|摔下|掉下|重物|壓傷|砸到/,
  "胸腹／頸部咬傷": /咬傷|被狗咬|被咬/,
  "肢體外傷或疑似骨折": /骨折|脫臼|跛|腿傷|腳傷|後腿.{0,3}傷|外傷/,
  "表層輕微外傷": /小擦傷|輕微擦傷|抓傷|破皮/,
  "外觀無大出血但受撞擊需防內出血": /外表.{0,6}(正常|沒.{0,3}血|小擦傷)|外觀.{0,6}(沒.{0,3}血|小擦傷)|沒有明顯出血|無明顯出血/,
  "無活動性出血": /沒有流血|沒流血|無出血|已止血/,
  "持續滲血": /滲血|一直流血|止不住/,
  "大量活動性出血或深部創傷": /大量.{0,3}血|噴血|湧出|深部|傷口很深/,

  // === paralysis_gait ===
  "單肢跛行／不負重": /一隻腳|單腳|單肢|不敢著地|跛/,
  "雙後肢無力或癱瘓": /雙後肢|兩隻後腳|後腳.{0,6}(無力|站不起|拖|癱)|後肢.{0,6}(無力|拖|癱)/,
  "四肢癱瘓無法起身": /四肢.{0,6}(無力|癱|無法)|全身癱|完全無法起身/,
  "步態不穩但尚可站立": /走路搖晃|步態不穩|站不穩|腳軟|腿軟/,
  "急性突發": /突然|突發|剛剛|剛才|幾分鐘|十幾分鐘|瞬間/,
  "漸進惡化": /漸漸|越來越|這幾天|這幾週|慢慢/,
  "肢端溫暖色澤正常": /肉墊.{0,4}(溫暖|熱|正常)/,
  "肢端冰冷／蒼白發紫": /(肉墊|腳掌|腳底|肢端|後腳).{0,6}(冰|冷|蒼白|發白|發紫)/,
  "排尿正常": /排尿正常|正常尿尿|可以正常尿/,
  "排尿困難或失禁": /尿不出|無法排尿|漏尿|失禁/,

  // === seizure_neuro ===
  "持續抽搐超過 5 分鐘": /正在抽搐|一直抽搐|抽搐.{0,6}(超過|5\s*分鐘|五分鐘|沒停|停不下來)/,
  "24h 內多次叢集發作": /抽搐.{0,6}(兩次|三次|多次|好幾次|反覆)|反覆抽搐/,
  "單次短暫抽搐已停止": /抽搐.{0,6}(一次|停了|已停|剛剛抽)/,
  "前庭症狀（歪頭／眼震／轉圈）": /歪頭|斜頸|眼震|眼球.{0,4}(震|跳|轉)|轉圈/,
  "突發昏厥或步態搖晃": /昏倒|昏厥|暈倒|走路搖晃|搖晃/,
  "已恢復清醒": /已.{0,3}清醒|恢復清醒|恢復正常/,
  "發作後意識尚未完全恢復": /呆滯|撞牆|看不見|還沒恢復/,
  "發作間未恢復意識": /沒恢復意識|一直昏迷/,
  "持續異常中": /還在.{0,3}(抽|喘|吐|暈)|仍在.{0,3}(抽|喘|吐|暈)|持續.{0,3}(抽|喘|吐|暈)/,

  // === respiratory ===
  "休息時起伏平順": /呼吸.{0,4}(平穩|平順|正常)|沒有費力/,
  "休息呼吸急促 >40/分": /呼吸.{0,4}(快|急促|超過\s*40|\d{2}\s*次)/,
  "嚴重呼吸窘迫姿勢": /(肚子|腹部|胸腹).{0,6}(大力|用力|劇烈)|伸長脖子|伸頸|無法趴下|喘不過氣|張口喘/,
  "無呼吸雜音": /沒有雜音|無雜音|沒咳嗽/,
  "間歇咳嗽": /咳|清喉嚨|乾咳/,
  "異常吸氣喘鳴或濕音": /喘鳴|哮鳴|濕音|粉紅泡沫|痰音|咕嚕/,

  // === hematemesis_bleeding ===
  "嘔吐帶鮮血／血塊": /吐血|嘔吐.{0,5}血|血塊/,
  "嘔吐物呈咖啡渣樣": /咖啡渣|深褐色嘔吐/,
  "鮮血便或瀝青樣黑便": /血便|黑便|柏油|大便.{0,4}血|便便.{0,4}血/,
  "鼻腔／口腔／體表出血": /流鼻血|鼻血|嘴.{0,3}流血|口腔.{0,3}出血|瘀斑|瘀血|流血/,
  "單次少量血絲": /血絲|少量血|一點血/,
  "反覆出血或含血塊": /反覆.{0,3}血|血塊|多次.{0,3}血/,
  "大量或持續性出血": /大量.{0,3}血|大出血|一直流血|止不住/,
  "無相關用藥或暴露史": /沒吃藥|無用藥|沒接觸/,
  "近期有 NSAIDs／類固醇用藥史": /止痛藥|消炎藥|類固醇|nsaid/i,
  "疑似接觸抗凝血物或尖銳異物": /老鼠藥|異物|骨頭|針|玻璃/,

  // === foreign_body ===
  "尖銳異物": /玻璃|針|骨頭|魚刺|尖銳/,
  "線狀異物": /線|毛線|髮圈|橡皮筋|塑膠繩|繩子/,
  "電池／磁鐵／腐蝕性異物": /電池|磁鐵|硬幣|化學/,
  "一般固體異物": /布塊|襪子|玩具|塑膠|果核|異物/,
  "明顯卡喉／無法吞嚥": /卡喉|噎到|抓嘴|乾嘔|流口水|無法吞嚥/,
  "偶爾嘔吐無卡喉": /偶爾.{0,2}吐|吐了一/,
  "暫無明顯外顯症狀": /沒什麼症狀|外觀正常|目前正常/,

  // === toxin ===
  "極高毒性物質暴露": /百合|防凍液|老鼠藥|殺蟲劑|農藥/,
  "人類藥物暴露": /人類.{0,3}藥|人藥|止痛藥|感冒藥|安眠藥|普拿疼|吃.{0,4}藥/,
  "高風險食物暴露": /巧克力|葡萄|木糖醇|洋蔥|大蒜|咖啡/,
  "毒蛇／蟾蜍／毒蟲暴露": /毒蛇|蛇咬|蟾蜍|毒蜂|虎頭蜂/,
  "不明物質暴露": /不明物質|不知道吃/,
  "暴露後 2 小時內": /剛剛|剛才|幾分鐘|半小時|三十分鐘|30\s*分鐘|1\s*小時|2\s*小時內|一小時|兩小時內/,
  "暴露後 2–6 小時": /(?:[2-6]|二|兩|三|四|五|六)\s*(?:個)?小時/,
  "暴露超過 6 小時": /超過\s*6\s*小時|昨天|昨晚|半天/,

  // === urinary ===
  "完全無尿排出": /無尿|沒有尿|沒尿|尿不出|排不出尿|空蹲|完全沒有尿/,
  "僅滴出極少量尿液": /滴尿|幾滴|一點點尿|極小尿塊/,
  "頻尿但有尿排出": /頻尿|一直.{0,4}尿|每次都有尿|仍有尿/,
  "尿色正常": /淡黃|尿色正常|沒有血|無血/,
  "肉眼可見血尿": /血尿|尿.{0,4}(紅|血|粉紅)/,

  // === eye ===
  "眼球外傷／脫出／出血": /脫出|穿刺|眼球.{0,4}(出血|外傷|破)/,
  "角膜混濁／瞳孔異常／失明": /混濁|發白|白濁|瞳孔|失明|看不見|撞到東西/,
  "劇烈瞇眼睜不開／眼白紅腫": /睜不開|睜不太開|緊閉|瞇眼|眼白.{0,4}紅|紅腫/,
  "輕微流淚可正常睜眼": /輕微流淚|分泌物|正常睜眼/,

  // === gi_distress ===
  "單次發作（1 次）": /吐了?一次|吐了?1\s*次|吐了一小|單次|大了一次|拉了一次|軟便一次/,
  "反覆 2–3 次": /(?:[23]|兩|二|三)\s*次/,
  "頻繁發作 4 次以上": /(?:[4-9]|四|五|六|多|好幾)\s*次|一直吐|狂吐|反覆嘔吐|每小時/,
  "可正常喝水未吐": /喝水.{0,4}(沒吐|未吐|正常)|會喝水/,
  "喝水即吐": /一喝水就吐|喝水就吐|喝水即吐/,
  "腹部外觀正常": /(肚子|腹部).{0,3}(正常|軟)/,
  "腹部鼓脹／反覆空乾嘔": /(肚子|腹部).{0,5}(鼓|脹|大|硬)|腹脹|脹氣|乾嘔|想吐.{0,5}吐不出/,

  // === reproductive ===
  "疑似難產警戒": /難產|陣痛|生不出|卡住/,
  "陰部異常膿血分泌物": /陰部.{0,5}(膿|血|分泌物|惡臭)|流膿/,
  "乳腺局部紅腫": /乳腺.{0,4}(紅|腫|痛)/,

  // === derm_allergy ===
  "急性臉部腫脹／全身蕁麻疹": /臉.{0,8}腫|眼皮.{0,8}腫|嘴唇.{0,6}腫|腫成|豬頭|蕁麻疹|全身.{0,4}(疹|腫)/,
  "局部皮膚紅疹／腫塊": /紅疹|抓癢|腫塊|局部.{0,3}腫/,
  "局部化膿滲液": /化膿|滲液|流膿/,

  // === general / other ===
  "僅發生 1 次": /一次|1\s*次|單次/,
  "發生 2–3 次": /(?:[23]|兩|二|三)\s*次/,
  "持續存在或超過 3 次": /持續|反覆|一直|超過\s*3\s*次/,
  "行為或外觀明顯異常": /異常|和平常不同|跟平常不一樣/,
  "逐漸緩解": /緩解|好轉|變好/,
  "維持原狀": /沒改善|沒變|維持/,
  "明顯惡化": /惡化|越來越嚴重|更嚴重/,
};

/**
 * Verifies that a candidate AI pre-check option value is explicitly grounded in the
 * owner's original `complaintText`. Options without a matching evidence rule are
 * strictly rejected (default-deny) to prevent LLM hallucination.
 */
export function hasComplaintEvidence(optionValue: string, complaintText: string): boolean {
  const pattern = PRECHECK_EVIDENCE_PATTERNS[optionValue];
  if (!pattern) return false;
  return pattern.test(complaintText);
}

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
3. precheckedAnswers 與 precheckedVitals 只能填寫下方清單中「完全一致的 value 字串」，且**僅限飼主原文明確寫出的事實**。飼主沒提到食慾、疼痛、牙齦或出血時，該鍵值必須省略不填，**嚴禁**推測「完全拒食」或補填「無明顯疼痛」「清醒正常」「未查看」。寧可留空 {}，不要亂猜。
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

  // Whitelist precheckedAnswers against exact real questions AND verify explicit grounding in complaintText
  const realQuestions = getMultiCategoryQuestions(finalCategories, pet);
  const questionMap = new Map(realQuestions.map((q) => [q.id, new Set(q.options.map((o) => o.value))]));
  const precheckedAnswers: Record<string, string[]> = {};
  if (raw.precheckedAnswers && typeof raw.precheckedAnswers === "object" && !Array.isArray(raw.precheckedAnswers)) {
    for (const [qId, vals] of Object.entries(raw.precheckedAnswers as Record<string, unknown>)) {
      const allowedValues = questionMap.get(qId);
      if (!allowedValues) continue;
      const list = Array.isArray(vals) ? vals : typeof vals === "string" ? [vals] : [];
      const valid = Array.from(
        new Set(
          list.filter(
            (v): v is string =>
              typeof v === "string" &&
              allowedValues.has(v) &&
              hasComplaintEvidence(v, complaintText)
          )
        )
      );
      if (valid.length > 0) precheckedAnswers[qId] = valid;
    }
  }

  // Whitelist precheckedVitals against exact ATOMIC_VITAL_QUESTIONS AND verify explicit grounding in complaintText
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
        new Set(
          list.filter(
            (v): v is string =>
              typeof v === "string" &&
              allowedValues.has(v) &&
              hasComplaintEvidence(v, complaintText)
          )
        )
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

  const prompt = `你是動物急診的「30 秒結構化交接摘要整理助手」。請將以下飼主已確認的本次客觀觀察，整理成給急診獸醫師 30 秒內可判讀的精簡條列摘要（3～4 行，繁體中文）。

【絕對安全紅線】
1. 緊急燈號已由臨床安全規則鎖定為「${levelLabel}」，你絕對不可調降或反駁此燈號。
2. 嚴禁自行推測或寫出任何疾病診斷名（DDx）、嚴禁推薦任何藥物名稱或劑量（Rx）。
3. 只聚焦整理本次急診主訴、發作時間軸、已確認的檢核重點與補問結果；既往病史與現行用藥已列於交接單下方「授權基線」欄位，本摘要內**不要**重複帶出既往疾病名稱。
4. 只回傳純 JSON：{"summary":"...","preVisitReminders":["...","..."]}

毛孩：${pet.name}（${pet.species === "cat" ? "貓" : "犬"}／${pet.breed || "米克斯"}／${pet.ageYears}歲／${pet.weightKg}kg）
規則鎖定燈號：${handover.level.toUpperCase()}
時間軸：${onsetTimeline || "依主訴"}
主訴：${handover.chiefComplaintTimeline}
飼主確認之檢核項目：${handover.keyObservations.slice(0, 10).join("；")}
補問確認結果：${followUpAnswers.map((qa) => `${qa.question}：${qa.answer}`).join("；") || "無"}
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
