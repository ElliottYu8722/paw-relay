import {
  ATOMIC_VITAL_QUESTIONS,
  CATEGORY_LABELS,
  detectCategories,
  getDynamicQuestions,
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
  /** Subset of precheckedAnswers auto-checked directly by deterministic critical rules (independent of AI). */
  rulePrecheckedAnswers?: Record<string, string[]>;
  /** Subset of precheckedVitals auto-checked directly by deterministic critical rules (independent of AI). */
  rulePrecheckedVitals?: Partial<VitalSignsSelection>;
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
  "脾肝破裂內出血",
  "脾肝破裂",
  "脾臟破裂",
  "肝臟破裂",
  "內臟破裂",
  "膀胱破裂",
  "顱內出血",
  "內出血",
  "腦震盪",
  "肺水腫",
  "鬱血性心衰竭",
  "心衰竭",
  "肥厚性心肌病",
  "心肌病",
  "心律不整",
  "急性腎損傷",
  "慢性腎病",
  "貓下泌尿道症候群",
  "下泌尿道症候群",
  "下泌尿道阻塞",
  "泌尿道阻塞",
  "尿道阻塞",
  "椎間盤突出",
  "腦膜炎",
  "胃翻轉",
  "胃扭轉",
  "胃擴張",
  "氣胸",
  "血胸",
  "胰臟炎",
  "胰腺炎",
  "角膜潰瘍",
  "青光眼",
  "高血壓",
  "低血糖",
  "喉頭水腫",
  "過敏性休克",
  "癲癇重積",
  "癲癇",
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

/**
 * Semantic neutralizations applied BEFORE clause-level DDx/Rx stripping so owner-reported
 * exposure context stays grammatically intact and never leaves broken stubs like
 * "誤食人類" or "公貓泌高危紅燈條件".
 */
const SAFE_SEMANTIC_REPLACEMENTS: [RegExp, string][] = [
  [
    /(?:誤食|誤吃|偷吃|誤吞|吃了)[^，。；！？\n]{0,4}(?:人類|人吃(?:的)?|人用(?:的)?)[^，。；！？\n]{0,4}(?:止痛藥|消炎藥|退燒藥|感冒藥|安眠藥|類固醇|抗生素|利尿劑|強心藥|普拿疼|布洛芬|藥物中毒|藥物|藥)/gi,
    "誤食人類常用藥物",
  ],
  [
    /(?:人類|人吃(?:的)?|人用(?:的)?)(?:止痛藥|消炎藥|退燒藥|感冒藥|安眠藥|類固醇|抗生素|利尿劑|強心藥|普拿疼|布洛芬)/gi,
    "人類常用藥物",
  ],
  [/(?:疑似|擔心|可能)?(?:藥物|食物|百合|巧克力|葡萄)?中毒/g, "疑似誤食危險物質"],
  [/公貓泌尿道阻塞/g, "公貓急性排尿困難"],
  [/下泌尿道阻塞|泌尿道阻塞|尿道阻塞/g, "急性排尿困難"],
];

const RED_DOWNGRADE_PATTERNS = [
  /不用急診|不需急診|不需要急診/,
  /先在家觀察即可|先觀察就好|看起來不嚴重|不算緊急|無須立即就醫/,
  /改為綠燈|降為綠燈|降為黃燈|屬於綠燈/,
];

type EvidencePolarity = "abnormal" | "normal";

interface EvidenceRule {
  pattern: RegExp;
  polarity: EvidencePolarity;
}

const DOUBLE_NEG_CHUNK =
  "(?:(?:不是|並非|並不是|才不是|絕不是|決不是|沒有|沒|並未|不會|不算)(?:說)?(?:完全|真的|徹底|全都|都|很|太)?|不(?:完全|真的|徹底))(?:沒有|沒|無|未|不|不會)";

/**
 * Safe in-clause bridge between a subject (e.g. 舌頭/嘴巴/後腿/牙齦) and a predicate:
 * allows non-negation modifiers, explicit double-negation chunks (e.g. 嘴巴不是沒有張開、嘴巴沒有完全不張開),
 * or uncertainty bridges (有沒有／有無), while rejecting single-negation bridges (e.g. 嘴巴沒有張開 / 牙齦沒有發紫).
 */
const SAFE_GAP_3 = `(?:${DOUBLE_NEG_CHUNK}|有沒有|有無|[^，。！？、；沒無未不]){0,3}`;
const SAFE_GAP_4 = `(?:${DOUBLE_NEG_CHUNK}|有沒有|有無|[^，。！？、；沒無未不]){0,4}`;
const SAFE_GAP_5 = `(?:${DOUBLE_NEG_CHUNK}|有沒有|有無|[^，。！？、；沒無未不]){0,5}`;
const SAFE_GAP_6 = `(?:${DOUBLE_NEG_CHUNK}|有沒有|有無|[^，。！？、；沒無未不]){0,6}`;

const CLAUSE_SPLIT_RE =
  /[，,。！？!?;；、\n]+|(?=(?:但是|但|不過|可是|反而|卻|結果|後來|現在|只是))/;

/**
 * Uncertainty query ("不確定有沒有發紫", "不知道舌頭有沒有發紫", "看不出來有沒有喘"):
 * conservatively keep AI-proposed abnormal alerts so potential red flags are not silently dropped,
 * while preventing normal/reassuring options from being prechecked.
 */
const UNCERTAIN_QUERY_PREFIX_RE =
  /(?:(?:不確定|不太確定|不知道|不清楚|看不出來|看不太出來|分不出來|沒辦法確認|無法確認)[^，。！？、；沒無未不]{0,4}(?:有沒有|有沒|有無|是否|是不是)?|有沒有|有無|是不是)(?:有|在|一直|出現|很|太)?$/;

const NORMAL_UNCERTAIN_INNER_RE = /(?:有沒有|有無|是否|是不是|正不正常)/;

/** Double negation (including degree modifiers like "沒有完全不" / "不是完全沒") -> affirmative (keep warning). */
const DOUBLE_NEG_PREFIX_RE = new RegExp(
  `${DOUBLE_NEG_CHUNK}(?:有|在|一直|出現|明顯|特別|很|太|看到|看見|吃過|吃到|吃了|吃|吞過|吞到|吞了|吞|咬過|咬到|咬|舔過|舔到|舔|服用|誤食|误食|接觸|接触|從|从)?$`
);

/**
 * Partial or hedged negation immediately preceding an AI-proposed abnormal symptom
 * (e.g. "好像沒有喘", "沒有完全發紫"): keep the warning conservatively when denial is uncertain.
 */
const AMBIGUOUS_NEG_PREFIX_RE =
  /(?:沒有完全|沒完全|不是完全|並非完全|不完全|好像沒|似乎沒|應該沒|可能沒)(?:有|在|一直|出現|明顯)?$/;

/** Clear, direct single negation immediately preceding a matched abnormal token within the same clause. */
const SINGLE_NEG_PREFIX_RE =
  /(?:沒有|沒|無|並無|未|未見|並未|不|不會|不是|並非|不算|無明顯)(?:有|在|一直|出現|明顯|特別|很|太|什麼|任何|看到|看見|發現|吃過|吃到|吃了|吃|吞過|吞到|吞了|吞|咬過|咬到|咬|舔過|舔到|舔|服用過|服用|誤食過|誤食|误食|接觸過|接觸|接触|碰過|碰到|從|从)?$/;

/** Negator immediately preceding a normal-option phrase (e.g. "不是" / "沒有完全" before "沒有喘" / "不喘"). */
const NORMAL_CANCEL_PREFIX_RE =
  /(?:(?:不是|並非|並不是|才不是|絕不是|決不是|不算|沒有|沒|並未)(?:說|很|太|算|完全|真的|徹底)?|不(?:完全|真的|徹底))$/;

function abnormalRule(pattern: RegExp): EvidenceRule {
  return { pattern, polarity: "abnormal" };
}

function normalRule(pattern: RegExp): EvidenceRule {
  return { pattern, polarity: "normal" };
}

/**
 * Deterministic evidence-grounding rules for EVERY pre-checkable option value across
 * `ATOMIC_VITAL_QUESTIONS` and `getDynamicQuestions`.
 *
 * Policy: DEFAULT-DENY. An AI pre-check is kept ONLY IF the owner's actual `complaintText`
 * matches the corresponding evidence rule (with clause-level negation & double-negation handling).
 * Unmentioned dimensions, "normal/no-pain" assumptions, and "unknown/not-checked" options are
 * strictly blocked so the AI can NEVER fabricate symptoms or silently pollute Step 3 handover observations.
 */
const PRECHECK_EVIDENCE_RULES: Record<string, EvidenceRule> = {
  // === ATOMIC_VITAL_QUESTIONS: mentation ===
  "清醒正常": normalRule(
    new RegExp(`清醒|很有精神|精神${SAFE_GAP_3}(?:正常|很好)|活力${SAFE_GAP_3}(?:正常|如常)|跑去玩`)
  ),
  "明顯焦躁不安": abnormalRule(/焦躁|坐立不安|走來走去|躁動|焦慮不安/),
  "精神低落／嗜睡": abnormalRule(
    new RegExp(
      `精神${SAFE_GAP_3}(?:差|低|不好|不佳|變差)|沒精神|嗜睡|懶洋洋|有點懶|不太想動|不想動|不太動|趴著不動|躺著不動|無精打采`
    )
  ),
  "極度虛弱／反應遲鈍": abnormalRule(
    new RegExp(
      `虛弱|反應遲鈍|叫${SAFE_GAP_4}(?:沒反應|不理|不太理|沒回應|不太回應)|喚${SAFE_GAP_4}不|呆滯|癱軟`
    )
  ),
  "昏迷／意識喪失": abnormalRule(
    new RegExp(
      `昏迷|昏倒|昏厥|暈倒|暈過去|昏過去|叫不醒|叫${SAFE_GAP_4}(?:好久才醒|半天才醒|不醒)|失去意識|沒意識|意識喪失`
    )
  ),

  // === ATOMIC_VITAL_QUESTIONS: breathing ===
  "呼吸平穩": normalRule(
    new RegExp(`呼吸${SAFE_GAP_5}(?:平穩|正常|平順)|沒有喘|沒喘|不喘`)
  ),
  "呼吸變快／胸腹起伏變大": abnormalRule(
    new RegExp(
      `呼吸${SAFE_GAP_4}(?:快|急促|變快)|胸腹${SAFE_GAP_4}起伏|肚子${SAFE_GAP_4}(?:用力|起伏)|一直喘|喘氣|喘`
    )
  ),
  "張口呼吸": abnormalRule(
    new RegExp(
      `張口呼吸|張口喘|張口|張嘴|張著嘴|開口呼吸|嘴巴${SAFE_GAP_4}(?:張開|張著|開開|打開|張大)`
    )
  ),
  "明顯呼吸費力／伸頸喘氣": abnormalRule(
    new RegExp(
      `呼吸${SAFE_GAP_4}(?:費力|困難|吃力)|肚子${SAFE_GAP_4}(?:大力|用力)|腹部${SAFE_GAP_4}(?:大力|用力)|伸頸|伸長脖子|喘不過氣|大口喘`
    )
  ),

  // === ATOMIC_VITAL_QUESTIONS: mucousMembrane ===
  "牙齦粉紅正常": normalRule(new RegExp(`(?:牙齦|舌頭|黏膜)${SAFE_GAP_4}(?:粉紅|正常)`)),
  "牙齦蒼白發白": abnormalRule(
    new RegExp(
      `(?:牙齦|舌頭|黏膜)${SAFE_GAP_6}(?:蒼白|慘白|發白|泛白|很白|偏白|白白|沒血色|無血色|顏色${SAFE_GAP_3}(?:很淡|偏淡|泛白|發白|很白)|很淡|偏淡)`
    )
  ),
  "黏膜發紫發紺": abnormalRule(
    new RegExp(`(?:牙齦|舌頭|黏膜)${SAFE_GAP_4}(?:發紫|發藍|發紺|紫紺|紫|藍|灰暗)|發紫|發藍|發紺|紫紺`)
  ),
  "黏膜異常充血或泛黃": abnormalRule(
    new RegExp(`(?:牙齦|舌頭|黏膜)${SAFE_GAP_4}(?:充血|鮮紅|泛黃|發黃)|黃疸`)
  ),

  // === ATOMIC_VITAL_QUESTIONS: painResponse ===
  "無明顯疼痛反應": normalRule(/沒有痛|沒痛|無痛|不痛|沒有疼痛/),
  "抗拒觸碰特定部位": abnormalRule(
    new RegExp(`不給碰|不讓碰|抗拒觸碰|一(?:摸|碰)就|(?:摸|碰)${SAFE_GAP_4}(?:叫|縮|咬|痛|躲|閃)`)
  ),
  "低鳴／弓背保護": abnormalRule(
    new RegExp(`低鳴|嗚咽|弓背|護肚|保護腹部|肚子痛|腹痛|舔${SAFE_GAP_3}(?:下腹|肚子)`)
  ),
  "持續劇烈哀嚎痛苦": abnormalRule(
    new RegExp(
      `痛到${SAFE_GAP_4}(?:哀嚎|慘叫|尖叫|哭叫|叫|哭|哀|嚎|吠)|哀嚎|慘叫|尖叫|劇痛|一直(?:叫痛|痛叫|哭叫|慘叫|哀嚎)`
    )
  ),

  // === ATOMIC_VITAL_QUESTIONS: appetite ===
  "食慾飲水正常": normalRule(
    new RegExp(`食慾${SAFE_GAP_3}(?:正常|很好|如常)|會吃|想吃|討吃|討罐|討零食|喝水吃飯`)
  ),
  "食慾減少": abnormalRule(
    new RegExp(`食慾${SAFE_GAP_3}(?:減|差|變差|低|不好)|胃口${SAFE_GAP_3}(?:差|不好)|吃很少|少吃|不愛吃`)
  ),
  "完全拒食或不喝水": abnormalRule(
    /拒食|完全不吃|都不吃|不吃飯|沒吃飯|不喝水|沒喝水|不吃不喝|吃不下|喝不下/
  ),

  // === duration ===
  "1 小時內": abnormalRule(
    /剛剛|剛才|幾分鐘|十幾分鐘|半小時|三十分鐘|30\s*分鐘|15\s*分鐘|不到.{0,3}小時|剛發生|一小時內|1\s*小時內/
  ),
  "1–6 小時": abnormalRule(/(?:[1-6]|一|兩|二|三|四|五|六)\s*(?:個)?小時|半天|從早上到下午/),
  "6–24 小時": abnormalRule(/昨晚|昨天|一整天|半天以上|超過\s*6\s*小時|十幾小時/),
  "超過 24 小時": abnormalRule(/前天|兩天|三天|幾天|超過\s*24\s*小時|超過一天|\d+\s*天/),

  // === trauma ===
  "車禍高能量撞擊": abnormalRule(/車禍|车祸|被車撞|被车撞|擦撞|汽機車|汽机车|汽車|汽车|機車|机车|撞到車|撞到车/),
  "高處墜樓或重物壓傷": abnormalRule(
    new RegExp(
      `(?:[從从]${SAFE_GAP_4})?(?:高處|高处|陽台|阳台|樓上|楼上|窗戶|窗户|窗台|窗邊|窗边|頂樓|顶楼|屋頂|屋顶|高樓|高楼|高台|樓梯|楼梯|貓跳台|猫跳台|櫃子|柜子|桌子|空中|半空|\\d+[樓楼]|[二三四五六七八九十兩两][樓楼])${SAFE_GAP_4}(?:掉下|摔下|跌下|跌落|摔落|墜落|坠落|掉|摔|跌|墜|坠)|墜樓|坠楼|墜落|坠落|掉下[樓楼]|摔下[樓楼]|跌下[樓楼]|重物|壓傷|压伤|砸到`
    )
  ),
  "胸腹／頸部咬傷": abnormalRule(/咬傷|咬伤|被狗咬|被貓咬|被猫咬|被咬/),
  "肢體外傷或疑似骨折": abnormalRule(
    new RegExp(`骨折|脫臼|跛|腿傷|腳傷|後腿${SAFE_GAP_3}傷|外傷`)
  ),
  "表層輕微外傷": abnormalRule(/小擦傷|輕微擦傷|抓傷|破皮/),
  "外觀無大出血但受撞擊需防內出血": abnormalRule(
    /外表.{0,6}(正常|沒.{0,3}血|小擦傷)|外觀.{0,6}(沒.{0,3}血|小擦傷)|沒有明顯出血|無明顯出血/
  ),
  "無活動性出血": normalRule(/沒有流血|沒流血|無出血|已止血/),
  "持續滲血": abnormalRule(/滲血|一直流血|止不住/),
  "大量活動性出血或深部創傷": abnormalRule(
    new RegExp(`大量${SAFE_GAP_3}血|噴血|湧出|深部|傷口很深`)
  ),

  // === paralysis_gait ===
  "單肢跛行／不負重": abnormalRule(/一隻腳|單腳|單肢|不敢著地|跛/),
  "雙後肢無力或癱瘓": abnormalRule(
    new RegExp(
      `(?:雙後(?:肢|腳|腿)|兩隻後(?:腳|腿|肢)|後(?:腳|腿|肢))${SAFE_GAP_6}(?:無力|沒力|使不上力|站不起|撐不起|拖|癱|不能動|動不了|不會動|軟)|雙後肢癱|雙後肢無力`
    )
  ),
  "四肢癱瘓無法起身": abnormalRule(
    new RegExp(`四肢${SAFE_GAP_6}(?:無力|沒力|癱|無法)|全身癱|完全無法起身`)
  ),
  "步態不穩但尚可站立": abnormalRule(/走路搖晃|步態不穩|站不穩|腳軟|腿軟/),
  "急性突發": abnormalRule(/突然|突發|剛剛|剛才|幾分鐘|十幾分鐘|瞬間/),
  "漸進惡化": abnormalRule(/漸漸|越來越|這幾天|這幾週|慢慢/),
  "肢端溫暖色澤正常": normalRule(new RegExp(`肉墊${SAFE_GAP_4}(?:溫暖|熱|正常)`)),
  "肢端冰冷／蒼白發紫": abnormalRule(
    new RegExp(`(?:肉墊|腳掌|腳底|肢端|後腳|後腿)${SAFE_GAP_6}(?:冰|冷|蒼白|發白|發紫)`)
  ),
  "排尿正常": normalRule(/排尿正常|正常尿尿|可以正常尿/),
  "排尿困難或失禁": abnormalRule(/尿不出|無法排尿|漏尿|失禁/),

  // === seizure_neuro ===
  "持續抽搐超過 5 分鐘": abnormalRule(
    new RegExp(`正在抽搐|一直抽搐|抽搐${SAFE_GAP_6}(?:超過|5\\s*分鐘|五分鐘|沒停|停不下來)`)
  ),
  "24h 內多次叢集發作": abnormalRule(
    new RegExp(`抽搐${SAFE_GAP_6}(?:兩次|三次|多次|好幾次|反覆)|反覆抽搐`)
  ),
  "單次短暫抽搐已停止": abnormalRule(
    new RegExp(`抽搐${SAFE_GAP_6}(?:一次|停了|已停|剛剛抽)`)
  ),
  "前庭症狀（歪頭／眼震／轉圈）": abnormalRule(
    new RegExp(`歪頭|斜頸|眼震|眼球${SAFE_GAP_4}(?:震|跳|轉)|轉圈`)
  ),
  "突發昏厥或步態搖晃": abnormalRule(/昏倒|昏厥|暈倒|暈過去|昏過去|走路搖晃|搖晃/),
  "已恢復清醒": normalRule(new RegExp(`已${SAFE_GAP_3}清醒|恢復清醒|恢復正常`)),
  "發作後意識尚未完全恢復": abnormalRule(/呆滯|撞牆|看不見|還沒恢復/),
  "發作間未恢復意識": abnormalRule(/沒恢復意識|一直昏迷/),
  "持續異常中": abnormalRule(
    new RegExp(`(?:還在|仍在|持續)${SAFE_GAP_3}(?:抽|喘|吐|暈)`)
  ),

  // === respiratory ===
  "休息時起伏平順": normalRule(new RegExp(`呼吸${SAFE_GAP_5}(?:平穩|平順|正常)|沒有費力`)),
  "休息呼吸急促 >40/分": abnormalRule(
    new RegExp(`呼吸${SAFE_GAP_4}(?:快|急促|超過\\s*40|\\d{2}\\s*次)`)
  ),
  "嚴重呼吸窘迫姿勢": abnormalRule(
    new RegExp(
      `(?:肚子|腹部|胸腹)${SAFE_GAP_6}(?:大力|用力|劇烈)|伸長脖子|伸頸|無法趴下|喘不過氣|張口喘|張嘴喘`
    )
  ),
  "無呼吸雜音": normalRule(/沒有雜音|無雜音|沒咳嗽/),
  "間歇咳嗽": abnormalRule(/咳|清喉嚨|乾咳/),
  "異常吸氣喘鳴或濕音": abnormalRule(/喘鳴|哮鳴|濕音|粉紅泡沫|痰音|咕嚕/),

  // === hematemesis_bleeding ===
  "嘔吐帶鮮血／血塊": abnormalRule(new RegExp(`吐血|嘔吐${SAFE_GAP_5}血|血塊`)),
  "嘔吐物呈咖啡渣樣": abnormalRule(/咖啡渣|深褐色嘔吐/),
  "鮮血便或瀝青樣黑便": abnormalRule(
    new RegExp(`血便|黑便|柏油|大便${SAFE_GAP_4}血|便便${SAFE_GAP_4}血`)
  ),
  "鼻腔／口腔／體表出血": abnormalRule(
    new RegExp(`流鼻血|鼻血|嘴${SAFE_GAP_3}流血|口腔${SAFE_GAP_3}出血|瘀斑|瘀血|流血`)
  ),
  "單次少量血絲": abnormalRule(/血絲|少量血|一點血/),
  "反覆出血或含血塊": abnormalRule(
    new RegExp(`反覆${SAFE_GAP_3}血|血塊|多次${SAFE_GAP_3}血`)
  ),
  "大量或持續性出血": abnormalRule(
    new RegExp(`大量${SAFE_GAP_3}血|大出血|一直流血|止不住`)
  ),
  "無相關用藥或暴露史": normalRule(/沒吃藥|無用藥|沒接觸/),
  "近期有 NSAIDs／類固醇用藥史": abnormalRule(/止痛藥|消炎藥|類固醇|nsaid/i),
  "疑似接觸抗凝血物或尖銳異物": abnormalRule(/老鼠藥|異物|骨頭|針|玻璃/),

  // === foreign_body ===
  "尖銳異物": abnormalRule(
    new RegExp(
      `玻璃|縫衣針|缝衣针|縫針|缝针|大頭針|大头针|別針|别针|迴紋針|回形针|釘書針|订书针|針頭|针头|(?:吞|吃|誤食|误食|誤吞|误吞|卡|刺)${SAFE_GAP_4}[針针]|骨頭|骨头|魚刺|鱼刺|尖銳|尖锐`
    )
  ),
  "線狀異物": abnormalRule(
    new RegExp(
      `釣魚線|钓鱼线|魚線|鱼线|牙線|牙线|耳機線|耳机线|充電線|充电线|數據線|数据线|傳輸線|传输线|電線|电线|電源線|电源线|延長線|延长线|網路線|网线|毛線|毛线|縫衣線|缝衣线|縫線|缝线|棉線|棉线|尼龍線|尼龙线|絲線|丝线|細線|细线|麻線|麻线|塑膠線|塑料线|線頭|线头|線團|线团|線球|线球|線狀|线状|髮圈|发圈|髮帶|发带|橡皮筋|皮筋|塑膠繩|塑料绳|繩子|绳子|繩索|绳索|麻繩|麻绳|棉繩|棉绳|拉繩|拉绳|鞋帶|鞋带|緞帶|缎带|彩帶|彩带|絲帶|丝带|打包帶|打包带|(?:吞|吃|誤食|误食|誤吞|误吞|咬|啃|拉出|卡|纏|缠)${SAFE_GAP_6}[線线]|[線线]${SAFE_GAP_4}(?:吞|吃進|吃进|卡|拉不出|露在|掛在|挂在)`
    )
  ),
  "電池／磁鐵／腐蝕性異物": abnormalRule(/電池|电池|磁鐵|磁铁|硬幣|硬币|化學|化学/),
  "一般固體異物": abnormalRule(/布塊|布块|襪子|袜子|玩具|塑膠|塑料|果核|異物|异物/),
  "明顯卡喉／無法吞嚥": abnormalRule(/卡喉|噎到|抓嘴|乾嘔|干呕|流口水|無法吞嚥|无法吞咽/),
  "偶爾嘔吐無卡喉": abnormalRule(/偶爾.{0,2}吐|吐了一/),
  "暫無明顯外顯症狀": normalRule(/沒什麼症狀|外觀正常|目前正常/),

  // === toxin ===
  "極高毒性物質暴露": abnormalRule(/百合|防凍液|防冻液|老鼠藥|老鼠药|殺蟲劑|杀虫剂|農藥|农药/),
  "人類藥物暴露": abnormalRule(
    new RegExp(
      `人類${SAFE_GAP_4}[藥药]|人(?:吃|用|類|类)(?:的)?[^，。！？、；沒無未不]{0,6}[藥药]|人[藥药]|止痛[藥药]|退[燒烧][藥药]|感冒[藥药]|安眠[藥药]|[鎮镇]定[藥药]|抗[憂优][鬱郁][藥药]|普拿疼|布洛芬|阿斯匹[靈灵]|阿司匹林|乙[醯酰]胺酚|[對对]乙[醯酰]氨基酚|ibuprofen|acetaminophen|paracetamol|tylenol|advil|naproxen|aspirin|(?:誤食|误食|誤吃|误吃|誤服|误服|偷吃|偷吞|誤吞|误吞|不小心(?:吃|吞)|[亂乱]吃|咬破|多吃|[過过]量)[^，。！？、；沒無未不]{0,10}[藥药]`,
      "i"
    )
  ),
  "高風險食物暴露": abnormalRule(/巧克力|葡萄|木糖醇|洋蔥|洋葱|大蒜|咖啡/),
  "毒蛇／蟾蜍／毒蟲暴露": abnormalRule(/毒蛇|蛇咬|蟾蜍|毒蜂|虎頭蜂|虎头蜂|毒蟲|毒虫/),
  "不明物質暴露": abnormalRule(/不明物質|不知道吃/),
  "暴露後 2 小時內": abnormalRule(
    /剛剛|剛才|幾分鐘|半小時|三十分鐘|30\s*分鐘|1\s*小時|2\s*小時內|一小時|兩小時內/
  ),
  "暴露後 2–6 小時": abnormalRule(/(?:[2-6]|二|兩|三|四|五|六)\s*(?:個)?小時/),
  "暴露超過 6 小時": abnormalRule(/超過\s*6\s*小時|昨天|昨晚|半天/),

  // === urinary ===
  "完全無尿排出": abnormalRule(
    /尿不出|排不出尿|擠不出尿|上不出尿|無尿|完全沒有尿(?!(?:血|不出))|沒(?:有)?尿(?!(?:血|不出))|空蹲|乾蹲|沒(?:有)?(?:看到|看見|發現|出現|留下)[^，。！？、；]{0,4}(?:尿塊|尿團|尿液|尿尿|排尿|尿(?!血))|(?:砂盆|貓砂)[^，。！？、；]{0,8}(?:全乾|乾的|沒濕|無結塊|沒(?:有)?結塊|沒(?:有)?尿塊)/
  ),
  "僅滴出極少量尿液": abnormalRule(/滴尿|幾滴|一點點尿|極小尿塊/),
  "頻尿但有尿排出": abnormalRule(/頻尿|一直.{0,4}尿|每次都有尿|仍有尿/),
  "尿色正常": normalRule(/淡黃|尿色正常|沒有血|無血/),
  "肉眼可見血尿": abnormalRule(new RegExp(`血尿|尿血|尿${SAFE_GAP_4}(?:紅|血|粉紅)`)),

  // === eye ===
  "眼球外傷／脫出／出血": abnormalRule(new RegExp(`脫出|穿刺|眼球${SAFE_GAP_4}(?:出血|外傷|破)`)),
  "角膜混濁／瞳孔異常／失明": abnormalRule(/混濁|發白|白濁|瞳孔|失明|看不見|撞到東西/),
  "劇烈瞇眼睜不開／眼白紅腫": abnormalRule(
    new RegExp(`睜不開|睜不太開|緊閉|瞇眼|眼白${SAFE_GAP_4}紅|紅腫`)
  ),
  "輕微流淚可正常睜眼": abnormalRule(/輕微流淚|分泌物|正常睜眼/),

  // === gi_distress ===
  "單次發作（1 次）": abnormalRule(/吐了?一次|吐了?1\s*次|吐了一小|單次|大了一次|拉了一次|軟便一次/),
  "反覆 2–3 次": abnormalRule(/(?:[23]|兩|二|三)\s*次/),
  "頻繁發作 4 次以上": abnormalRule(/(?:[4-9]|四|五|六|多|好幾)\s*次|一直吐|狂吐|反覆嘔吐|每小時/),
  "可正常喝水未吐": normalRule(new RegExp(`喝水${SAFE_GAP_3}(?:沒吐|未吐|正常)|會喝水`)),
  "喝水即吐": abnormalRule(/一喝水就吐|喝水就吐|喝水即吐/),
  "腹部外觀正常": normalRule(new RegExp(`(?:肚子|腹部)${SAFE_GAP_3}(?:正常|軟)`)),
  "腹部鼓脹／反覆空乾嘔": abnormalRule(
    new RegExp(`(?:肚子|腹部)${SAFE_GAP_5}(?:鼓|脹|大|硬)|腹脹|脹氣|乾嘔|想吐.{0,5}吐不出`)
  ),

  // === reproductive ===
  "疑似難產警戒": abnormalRule(/難產|陣痛|生不出|卡住/),
  "陰部異常膿血分泌物": abnormalRule(new RegExp(`陰部${SAFE_GAP_5}(?:膿|血|分泌物|惡臭)|流膿`)),
  "乳腺局部紅腫": abnormalRule(new RegExp(`乳腺${SAFE_GAP_4}(?:紅|腫|痛)`)),

  // === derm_allergy ===
  "急性臉部腫脹／全身蕁麻疹": abnormalRule(
    new RegExp(
      `臉${SAFE_GAP_6}腫|眼皮${SAFE_GAP_6}腫|嘴唇${SAFE_GAP_6}腫|腫成|豬頭|蕁麻疹|全身${SAFE_GAP_4}(?:疹|腫)`
    )
  ),
  "局部皮膚紅疹／腫塊": abnormalRule(new RegExp(`紅疹|抓癢|腫塊|局部${SAFE_GAP_3}腫`)),
  "局部化膿滲液": abnormalRule(/化膿|滲液|流膿/),

  // === general / other ===
  "僅發生 1 次": abnormalRule(/一次|1\s*次|單次/),
  "發生 2–3 次": abnormalRule(/(?:[23]|兩|二|三)\s*次/),
  "持續存在或超過 3 次": abnormalRule(/持續|反覆|一直|超過\s*3\s*次/),
  "行為或外觀明顯異常": abnormalRule(/異常|和平常不同|跟平常不一樣/),
  "逐漸緩解": normalRule(/緩解|好轉|變好/),
  "維持原狀": abnormalRule(/沒改善|沒變|維持/),
  "明顯惡化": abnormalRule(/惡化|越來越嚴重|更嚴重/),
};

function isAbnormalMatchNegated(clause: string, matchIndex: number): boolean {
  const prefix = clause.slice(Math.max(0, matchIndex - 14), matchIndex);
  if (!prefix) return false;
  if (UNCERTAIN_QUERY_PREFIX_RE.test(prefix)) return false;
  if (DOUBLE_NEG_PREFIX_RE.test(prefix)) return false;
  if (AMBIGUOUS_NEG_PREFIX_RE.test(prefix)) return false;
  return SINGLE_NEG_PREFIX_RE.test(prefix);
}

function isNormalMatchCancelled(clause: string, matchIndex: number, matchText: string): boolean {
  if (NORMAL_UNCERTAIN_INNER_RE.test(matchText)) return true;
  const prefix = clause.slice(Math.max(0, matchIndex - 14), matchIndex);
  if (!prefix) return false;
  if ((matchText.startsWith("沒有") || matchText.startsWith("沒")) && prefix.endsWith("有")) {
    return true;
  }
  if (UNCERTAIN_QUERY_PREFIX_RE.test(prefix)) return true;
  return NORMAL_CANCEL_PREFIX_RE.test(prefix);
}

function matchesEvidenceWithNegation(rule: EvidenceRule, complaintText: string): boolean {
  if (!complaintText || !complaintText.trim()) return false;
  const clauses = complaintText
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean);
  const baseFlags = rule.pattern.flags.replace(/g/g, "");
  const globalRe = new RegExp(rule.pattern.source, `${baseFlags}g`);

  for (const clause of clauses) {
    globalRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = globalRe.exec(clause)) !== null) {
      if (match[0].length === 0) {
        globalRe.lastIndex += 1;
        continue;
      }
      if (rule.polarity === "normal") {
        if (!isNormalMatchCancelled(clause, match.index, match[0])) return true;
      } else {
        if (!isAbnormalMatchNegated(clause, match.index)) return true;
      }
    }
  }
  return false;
}

function pruneConflictingNormalOptions(values: string[]): string[] {
  if (values.length <= 1) return values;
  const hasAbnormal = values.some((v) => PRECHECK_EVIDENCE_RULES[v]?.polarity === "abnormal");
  if (!hasAbnormal) return values;
  return values.filter((v) => PRECHECK_EVIDENCE_RULES[v]?.polarity !== "normal");
}

const HEIGHT_LOCATION_RE =
  /高處|高处|陽台|阳台|樓上|楼上|窗戶|窗户|窗台|窗邊|窗边|頂樓|顶楼|屋頂|屋顶|高樓|高楼|高台|樓梯|楼梯|貓跳台|猫跳台|櫃子|柜子|桌子|空中|半空|\d+[樓楼]|[二三四五六七八九十兩两][樓楼]/;
const FALL_ACTION_RE =
  /掉下來|掉下来|掉下去|摔下來|摔下来|摔下去|跌下來|跌下来|跌下去|跌落|摔落|墜落|坠落/g;
const SHEDDING_SUBJECT_BEFORE_FALL_RE =
  /(?:毛|毛髮|毛发|牙齒|牙齿|乳牙|指甲|爪子|皮屑|結痂|结痂)[^，。！？、；]{0,4}$/;
const VET_PRESCRIBED_NORMAL_USE_RE =
  /(?:獸醫開的|兽医开的|醫師開的|医师开的|醫生開的|医生开的|醫院開的|医院开的|診所開的|诊所开的|處方|处方|照醫囑|照医嘱|按醫囑|按医嘱|依醫囑|依医嘱|正常服用|按時吃|按时吃|按時服|按时服)/;
const DRUG_EXPOSURE_OVERRIDE_RE =
  /(?:誤食|误食|誤吃|误吃|偷吃|偷吞|誤吞|误吞|亂吃|乱吃|咬破|多吃|過量|过量|人類|人类|人吃|人用|人藥|人药)/;

const HEIGHT_NEG_PREFIX_RE =
  /(?:沒有|沒|無|並無|未|並未|不是|並非|不會)(?:在|從|从|爬到|跑到|站到|跳到|待在)?$/;

function hasCrossClauseHeightFallEvidence(complaintText: string): boolean {
  const clauses = complaintText
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean);
  if (clauses.length < 2) return false;
  const heightClauses: number[] = [];
  const fallClauses: number[] = [];
  for (let i = 0; i < clauses.length; i += 1) {
    const clause = clauses[i];
    const heightMatch = HEIGHT_LOCATION_RE.exec(clause);
    if (heightMatch) {
      const hPrefix = clause.slice(Math.max(0, heightMatch.index - 10), heightMatch.index);
      const heightNegated =
        isAbnormalMatchNegated(clause, heightMatch.index) ||
        (!DOUBLE_NEG_PREFIX_RE.test(hPrefix) && HEIGHT_NEG_PREFIX_RE.test(hPrefix));
      if (!heightNegated) heightClauses.push(i);
    }
    FALL_ACTION_RE.lastIndex = 0;
    let fallMatch: RegExpExecArray | null;
    while ((fallMatch = FALL_ACTION_RE.exec(clause)) !== null) {
      if (isAbnormalMatchNegated(clause, fallMatch.index)) continue;
      if (SHEDDING_SUBJECT_BEFORE_FALL_RE.test(clause.slice(0, fallMatch.index))) continue;
      fallClauses.push(i);
      break;
    }
  }
  return heightClauses.some((hi) => fallClauses.some((fi) => fi !== hi));
}

function hasHumanDrugExposureEvidence(rule: EvidenceRule, complaintText: string): boolean {
  const clauses = complaintText
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean);
  const baseFlags = rule.pattern.flags.replace(/g/g, "");
  const globalRe = new RegExp(rule.pattern.source, `${baseFlags}g`);
  for (const clause of clauses) {
    // Allow normal vet-prescribed dosing unless overdose / accidental / human drug cues exist
    if (VET_PRESCRIBED_NORMAL_USE_RE.test(clause) && !DRUG_EXPOSURE_OVERRIDE_RE.test(clause)) {
      continue;
    }
    globalRe.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = globalRe.exec(clause)) !== null) {
      if (match[0].length === 0) {
        globalRe.lastIndex += 1;
        continue;
      }
      if (!isAbnormalMatchNegated(clause, match.index)) return true;
    }
  }
  return false;
}

/**
 * Verifies that a candidate AI pre-check option value is explicitly grounded in the
 * owner's original `complaintText`. Options without a matching evidence rule are
 * strictly rejected (default-deny) to prevent LLM hallucination.
 */
export function hasComplaintEvidence(optionValue: string, complaintText: string): boolean {
  const rule = PRECHECK_EVIDENCE_RULES[optionValue];
  if (!rule || !complaintText || !complaintText.trim()) return false;
  if (optionValue === "人類藥物暴露") {
    return hasHumanDrugExposureEvidence(rule, complaintText);
  }
  if (matchesEvidenceWithNegation(rule, complaintText)) return true;
  if (optionValue === "高處墜樓或重物壓傷") {
    return hasCrossClauseHeightFallEvidence(complaintText);
  }
  return false;
}

interface RuleCriticalAnswerSpec {
  category: TriageCategory;
  questionId: string;
  value: string;
  requireRuleCategory?: boolean;
}

interface RuleCriticalVitalSpec {
  key: keyof VitalSignsSelection;
  value: string;
  catOnly?: boolean;
}

/**
 * Deterministic red-flag symptoms that MUST be auto-prechecked directly from the owner's
 * complaintText (via negation-aware `hasComplaintEvidence`), completely independent of
 * whether Gemini chose to pre-check them or whether AI is offline.
 */
const RULE_CRITICAL_ANSWER_SPECS: RuleCriticalAnswerSpec[] = [
  { category: "trauma", questionId: "traumaMechanism", value: "車禍高能量撞擊" },
  { category: "trauma", questionId: "traumaMechanism", value: "高處墜樓或重物壓傷" },
  { category: "trauma", questionId: "traumaMechanism", value: "胸腹／頸部咬傷" },
  { category: "trauma", questionId: "traumaBleeding", value: "大量活動性出血或深部創傷" },
  { category: "paralysis_gait", questionId: "limbScope", value: "雙後肢無力或癱瘓" },
  { category: "paralysis_gait", questionId: "limbScope", value: "四肢癱瘓無法起身" },
  { category: "paralysis_gait", questionId: "pawPerfusion", value: "肢端冰冷／蒼白發紫" },
  { category: "seizure_neuro", questionId: "neuroEvent", value: "持續抽搐超過 5 分鐘" },
  { category: "seizure_neuro", questionId: "neuroEvent", value: "24h 內多次叢集發作" },
  { category: "seizure_neuro", questionId: "postIctal", value: "發作間未恢復意識" },
  { category: "respiratory", questionId: "respEffort", value: "嚴重呼吸窘迫姿勢" },
  { category: "respiratory", questionId: "respSound", value: "異常吸氣喘鳴或濕音" },
  { category: "hematemesis_bleeding", questionId: "bleedSource", value: "嘔吐帶鮮血／血塊" },
  { category: "hematemesis_bleeding", questionId: "bleedSource", value: "嘔吐物呈咖啡渣樣" },
  { category: "hematemesis_bleeding", questionId: "bleedVolume", value: "大量或持續性出血" },
  { category: "foreign_body", questionId: "fbType", value: "尖銳異物", requireRuleCategory: true },
  { category: "foreign_body", questionId: "fbType", value: "線狀異物" },
  { category: "foreign_body", questionId: "fbType", value: "電池／磁鐵／腐蝕性異物" },
  { category: "foreign_body", questionId: "fbSwallow", value: "明顯卡喉／無法吞嚥", requireRuleCategory: true },
  { category: "toxin", questionId: "toxinClass", value: "極高毒性物質暴露" },
  { category: "toxin", questionId: "toxinClass", value: "人類藥物暴露" },
  { category: "toxin", questionId: "toxinClass", value: "高風險食物暴露" },
  { category: "toxin", questionId: "toxinClass", value: "毒蛇／蟾蜍／毒蟲暴露" },
  { category: "urinary", questionId: "urineVolume", value: "完全無尿排出" },
  { category: "eye", questionId: "eyeAppearance", value: "眼球外傷／脫出／出血" },
  { category: "eye", questionId: "eyeAppearance", value: "角膜混濁／瞳孔異常／失明", requireRuleCategory: true },
  { category: "gi_distress", questionId: "giAbdomen", value: "腹部鼓脹／反覆空乾嘔" },
  { category: "reproductive", questionId: "reproSign", value: "疑似難產警戒" },
  { category: "reproductive", questionId: "reproSign", value: "陰部異常膿血分泌物" },
];

const RULE_CRITICAL_VITAL_SPECS: RuleCriticalVitalSpec[] = [
  { key: "mentation", value: "極度虛弱／反應遲鈍" },
  { key: "mentation", value: "昏迷／意識喪失" },
  { key: "breathing", value: "張口呼吸", catOnly: true },
  { key: "breathing", value: "明顯呼吸費力／伸頸喘氣" },
  { key: "mucousMembrane", value: "牙齦蒼白發白" },
  { key: "mucousMembrane", value: "黏膜發紫發紺" },
  { key: "painResponse", value: "持續劇烈哀嚎痛苦" },
];

export interface RuleCriticalPrechecks {
  categories: TriageCategory[];
  precheckedAnswers: Record<string, string[]>;
  precheckedVitals: Partial<VitalSignsSelection>;
}

/**
 * Extracts deterministic critical red-flag pre-checks directly from `complaintText`.
 * Negated symptoms ("沒有發紫", "沒有張口", "沒喘", "沒有尿不出來") are strictly excluded;
 * double negations and uncertainty queries ("不是沒有尿不出來", "不確定有沒有發紫") conservatively keep alerts.
 */
export function extractRuleCriticalPrechecks(
  pet: Pick<PetProfile, "species"> | undefined,
  complaintText: string
): RuleCriticalPrechecks {
  const categories: TriageCategory[] = [];
  const precheckedAnswers: Record<string, string[]> = {};
  const precheckedVitals: Partial<VitalSignsSelection> = {};
  if (!complaintText || !complaintText.trim()) {
    return { categories, precheckedAnswers, precheckedVitals };
  }

  const ruleCatSet = new Set<TriageCategory>(detectCategories(complaintText));

  for (const spec of RULE_CRITICAL_ANSWER_SPECS) {
    if (spec.requireRuleCategory && !ruleCatSet.has(spec.category)) continue;
    if (!hasComplaintEvidence(spec.value, complaintText)) continue;
    const list = precheckedAnswers[spec.questionId] || [];
    if (!list.includes(spec.value)) {
      list.push(spec.value);
      precheckedAnswers[spec.questionId] = list;
    }
    if (!categories.includes(spec.category)) {
      categories.push(spec.category);
    }
  }

  for (const spec of RULE_CRITICAL_VITAL_SPECS) {
    if (spec.catOnly && pet?.species !== "cat") continue;
    if (!hasComplaintEvidence(spec.value, complaintText)) continue;
    const list = precheckedVitals[spec.key] || [];
    if (!list.includes(spec.value)) {
      list.push(spec.value);
      precheckedVitals[spec.key] = list;
    }
  }

  return { categories, precheckedAnswers, precheckedVitals };
}

const EXTRA_PREVISIT_TERM_RES = EXTRA_PREVISIT_BLOCKED_TERMS.map((term) =>
  /^[A-Za-z]+$/.test(term)
    ? new RegExp(`\\b${escapeRegex(term)}\\b`, "i")
    : new RegExp(escapeRegex(term), "i")
);

function containsExtraPreVisitTerm(segment: string): boolean {
  return EXTRA_PREVISIT_TERM_RES.some((re) => re.test(segment));
}

/**
 * Strips any leaked DDx/Rx terms from pre-visit owner-facing AI text at parenthetical/clause level
 * so removing blocked diagnoses/drugs never leaves broken fragments (e.g. "誤食人類", "公貓泌高危紅燈條件").
 * Returns empty string if the text becomes meaningless after sanitization.
 */
export function sanitizePreVisitOwnerText(raw: string): string {
  let cleaned = (raw || "").trim();
  if (!cleaned) return "";

  for (const [pattern, replacement] of SAFE_SEMANTIC_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  const lines: string[] = [];
  for (const rawLine of cleaned.replace(/\r\n/g, "\n").split("\n")) {
    const bulletMatch = rawLine.match(/^(\s*[•\-]\s*)/);
    const bullet = bulletMatch ? bulletMatch[1] : "";
    const body = (bullet ? rawLine.slice(bullet.length) : rawLine)
      .replace(/（[^（）]*）/g, (m) => (containsExtraPreVisitTerm(m) ? "" : m))
      .replace(/\([^()]*\)/g, (m) => (containsExtraPreVisitTerm(m) ? "" : m));

    const tokens = body.match(/[^，。；！？!?]+[，。；！？!?]?/g) || [];
    const safeTokens = tokens.filter((tok) => !containsExtraPreVisitTerm(tok));
    let rebuilt = safeTokens
      .join("")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/^[，。、；：:\s]+/g, "")
      .replace(/[，、；：:\s]+$/g, "")
      .trim();
    if (rebuilt.replace(/[^\u4e00-\u9fffA-Za-z]/g, "").length >= 2) {
      if (bullet) rebuilt = `${bullet.trimEnd()} ${rebuilt}`;
      lines.push(rebuilt);
    }
  }

  const preFiltered = lines.join("\n").trim();
  if (!preFiltered) return "";
  const filtered = filterOwnerText(preFiltered);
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

const ALL_CLINICAL_CATEGORIES: TriageCategory[] = (
  Object.keys(CATEGORY_LABELS) as TriageCategory[]
).filter((k) => k !== "general" && k !== "other");

/** Primary high-acuity question IDs exposed to Gemini when rule detection falls back to `general`. */
const GENERAL_FALLBACK_CRITICAL_QUESTION_IDS = new Set([
  "traumaMechanism",
  "traumaBleeding",
  "limbScope",
  "pawPerfusion",
  "neuroEvent",
  "respEffort",
  "bleedSource",
  "fbType",
  "fbSwallow",
  "toxinClass",
  "urineVolume",
  "eyeAppearance",
  "giFreq",
  "giAbdomen",
  "reproSign",
  "allergyScope",
  "duration",
]);

/**
 * Builds the Gemini prompt for Step 1 -> Step 2 structured clinical complaint extraction.
 * Instructs Gemini to extract symptoms, timeline, missing info, 1-2 clarifying follow-up questions,
 * and candidate pre-checked Step 2 options strictly from the rule catalog.
 */
export function buildTriageExtractionPrompt(pet: PetProfile, complaintText: string): string {
  const ruleCategories = detectCategories(complaintText);
  const isGeneralOnly = ruleCategories.length === 1 && ruleCategories[0] === "general";
  const candidateQuestions = isGeneralOnly
    ? getMultiCategoryQuestions(ALL_CLINICAL_CATEGORIES, pet).filter((q) =>
        GENERAL_FALLBACK_CRITICAL_QUESTION_IDS.has(q.id)
      )
    : getMultiCategoryQuestions(ruleCategories, pet);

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

  // 1b. Deterministically extract critical red-flag pre-checks directly from complaintText
  // so red-flag symptoms NEVER depend on whether Gemini chose to pre-check them.
  const ruleCritical = extractRuleCriticalPrechecks(pet, complaintText);

  // 1c. Also infer clinical categories from evidence-verified AI precheckedAnswers if AI omitted the category
  const clinicalQuestionIndex = new Map<
    string,
    { category: TriageCategory; allowedValues: Set<string> }
  >();
  for (const cat of ALL_CLINICAL_CATEGORIES) {
    for (const q of getDynamicQuestions(cat, pet)) {
      if (q.id === "duration" || clinicalQuestionIndex.has(q.id)) continue;
      clinicalQuestionIndex.set(q.id, {
        category: cat,
        allowedValues: new Set(q.options.map((o) => o.value)),
      });
    }
  }
  const answerInferredCategories: TriageCategory[] = [...ruleCritical.categories];
  if (
    raw.precheckedAnswers &&
    typeof raw.precheckedAnswers === "object" &&
    !Array.isArray(raw.precheckedAnswers)
  ) {
    for (const [qId, vals] of Object.entries(raw.precheckedAnswers as Record<string, unknown>)) {
      const meta = clinicalQuestionIndex.get(qId);
      if (!meta) continue;
      const list = Array.isArray(vals) ? vals : typeof vals === "string" ? [vals] : [];
      const hasVerifiedOption = list.some(
        (v): v is string =>
          typeof v === "string" &&
          meta.allowedValues.has(v) &&
          hasComplaintEvidence(v, complaintText)
      );
      if (hasVerifiedOption && !answerInferredCategories.includes(meta.category)) {
        answerInferredCategories.push(meta.category);
      }
    }
  }

  // 2. Append rule-critical categories unconditionally (never dropped), then a bounded number of additional AI categories.
  const maxExtras = preservedRuleCategories.length > 0 ? MAX_AI_EXTRA_CATEGORIES : 3;
  const aiExtraCategories: TriageCategory[] = [];
  for (const c of ruleCritical.categories) {
    if (c !== "general" && !seen.has(c)) {
      seen.add(c);
      aiExtraCategories.push(c);
    }
  }
  for (const c of [...answerInferredCategories, ...aiCategories]) {
    if (aiExtraCategories.length >= maxExtras) break;
    if (c !== "general" && !seen.has(c)) {
      seen.add(c);
      aiExtraCategories.push(c);
    }
  }

  const finalCategories: TriageCategory[] =
    preservedRuleCategories.length > 0 || aiExtraCategories.length > 0
      ? [...preservedRuleCategories, ...aiExtraCategories]
      : ["general"];

  // Whitelist AI precheckedAnswers AND merge deterministic rule-critical precheckedAnswers
  const realQuestions = getMultiCategoryQuestions(finalCategories, pet);
  const questionMap = new Map(realQuestions.map((q) => [q.id, new Set(q.options.map((o) => o.value))]));
  const precheckedAnswers: Record<string, string[]> = {};
  if (raw.precheckedAnswers && typeof raw.precheckedAnswers === "object" && !Array.isArray(raw.precheckedAnswers)) {
    for (const [qId, vals] of Object.entries(raw.precheckedAnswers as Record<string, unknown>)) {
      const allowedValues = questionMap.get(qId);
      if (!allowedValues) continue;
      const list = Array.isArray(vals) ? vals : typeof vals === "string" ? [vals] : [];
      const valid = pruneConflictingNormalOptions(
        Array.from(
          new Set(
            list.filter(
              (v): v is string =>
                typeof v === "string" &&
                allowedValues.has(v) &&
                hasComplaintEvidence(v, complaintText)
            )
          )
        )
      );
      if (valid.length > 0) precheckedAnswers[qId] = valid;
    }
  }
  for (const [qId, vals] of Object.entries(ruleCritical.precheckedAnswers)) {
    const allowedValues = questionMap.get(qId);
    if (!allowedValues) continue;
    const merged = pruneConflictingNormalOptions(
      Array.from(
        new Set([...(precheckedAnswers[qId] || []), ...vals.filter((v) => allowedValues.has(v))])
      )
    );
    if (merged.length > 0) precheckedAnswers[qId] = merged;
  }

  // Whitelist AI precheckedVitals AND merge deterministic rule-critical precheckedVitals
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
      const valid = pruneConflictingNormalOptions(
        Array.from(
          new Set(
            list.filter(
              (v): v is string =>
                typeof v === "string" &&
                allowedValues.has(v) &&
                hasComplaintEvidence(v, complaintText)
            )
          )
        )
      );
      if (valid.length > 0) precheckedVitals[key] = valid;
    }
  }
  for (const [k, vals] of Object.entries(ruleCritical.precheckedVitals)) {
    const key = k as keyof VitalSignsSelection;
    const allowedValues = vitalMap.get(key);
    if (!allowedValues || !vals) continue;
    const merged = pruneConflictingNormalOptions(
      Array.from(
        new Set([...(precheckedVitals[key] || []), ...vals.filter((v) => allowedValues.has(v))])
      )
    );
    if (merged.length > 0) precheckedVitals[key] = merged;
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
    rulePrecheckedAnswers: ruleCritical.precheckedAnswers,
    rulePrecheckedVitals: ruleCritical.precheckedVitals,
  };
}

export function buildLocalFallbackExtraction(
  complaintText: string,
  reasonNotice = "AI 暫時無法連線，已自動切回本機快速檢核清單（緊急燈號仍由臨床規則完整把關）。",
  pet?: Pick<PetProfile, "species">
): AiTriageExtraction {
  const baseCategories = detectCategories(complaintText);
  const ruleCritical = extractRuleCriticalPrechecks(pet, complaintText);
  const mergedNonGeneral = Array.from(
    new Set<TriageCategory>([
      ...baseCategories.filter((c) => c !== "general"),
      ...ruleCritical.categories.filter((c) => c !== "general"),
    ])
  );
  const categories: TriageCategory[] = mergedNonGeneral.length > 0 ? mergedNonGeneral : ["general"];
  return {
    source: "rule_fallback",
    categories,
    extractedSymptoms: [],
    onsetTimeline: extractTimelineHeuristic(complaintText),
    missingInfo: detectLocalMissingInfo(complaintText),
    followUpQuestions: [],
    precheckedAnswers: ruleCritical.precheckedAnswers,
    precheckedVitals: ruleCritical.precheckedVitals,
    rulePrecheckedAnswers: ruleCritical.precheckedAnswers,
    rulePrecheckedVitals: ruleCritical.precheckedVitals,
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
    return buildLocalFallbackExtraction("", "請先輸入毛孩狀況或點選常見症狀。", input.pet);
  }

  try {
    const prompt = buildTriageExtractionPrompt(input.pet, combined);
    const json = await callJsonImpl(prompt);
    if (!json) {
      return buildLocalFallbackExtraction(combined, undefined, input.pet);
    }
    return sanitizeAiTriageExtraction(json, input.pet, combined);
  } catch {
    return buildLocalFallbackExtraction(combined, undefined, input.pet);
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

  const safeReminders = (handover.firstAidWarnings || [])
    .slice(0, 2)
    .map((line) => sanitizePreVisitOwnerText(line))
    .filter(Boolean);

  return {
    summary: safeLines.join("\n") || lines.join("\n"),
    preVisitReminders:
      safeReminders.length > 0
        ? safeReminders
        : [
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
2. 嚴禁自行推測或寫出任何疾病診斷名或器官傷病推測（例如氣胸、內出血、脾肝破裂、腦震盪、膀胱破裂、癲癇、心臟病、肺水腫、尿道阻塞、胰臟炎、腎衰竭、低血糖、中毒等），也嚴禁推薦任何藥物名稱或劑量（Rx）。
3. 只聚焦整理本次急診主訴、發作時間軸、已確認的檢核重點與補問結果；既往病史與現行用藥已列於交接單下方「授權基線」欄位，本摘要內**不要**重複帶出既往疾病名稱。
4. 嚴禁自行推定或補寫飼主未提及的時間長度（例如飼主未提及小時數時，絕對不可寫出「過去 6 小時內」「過去 12 小時內」）。
5. 只回傳純 JSON：{"summary":"...","preVisitReminders":["...","..."]}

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

    const ownerTimeSource = [
      handover.chiefComplaintTimeline,
      onsetTimeline || "",
      ...followUpAnswers.map((qa) => `${qa.question} ${qa.answer}`),
    ].join(" ");
    let cleanedSummary = sanitizePreVisitOwnerText(rawSummary);
    if (!/(?:6|六)\s*(?:個)?小時/.test(ownerTimeSource)) {
      cleanedSummary = cleanedSummary.replace(/(?:過去|近)\s*(?:6|六)\s*(?:個)?小時內?/g, "目前");
    }
    if (!/(?:12|十二)\s*(?:個)?小時/.test(ownerTimeSource)) {
      cleanedSummary = cleanedSummary.replace(/(?:過去|近)\s*(?:12|十二)\s*(?:個)?小時內?/g, "本次");
    }
    const safeSummary = cleanedSummary.trim();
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
