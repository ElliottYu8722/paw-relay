import { TAOYUAN_DEMO_CLINICS } from "../data/demoData.ts";
import { evaluateTriage } from "./triage.ts";
import type {
  Medication,
  PetProfile,
  SoapHandover,
  TriageLevel,
  TriageQuestion,
} from "../types/pet.ts";

export type TriageCategory =
  | "trauma"
  | "paralysis_gait"
  | "seizure_neuro"
  | "respiratory"
  | "hematemesis_bleeding"
  | "foreign_body"
  | "toxin"
  | "urinary"
  | "eye"
  | "gi_distress"
  | "reproductive"
  | "derm_allergy"
  | "other"
  | "general";

export interface VitalSignsSelection {
  mentation: string[];
  breathing: string[];
  mucousMembrane: string[];
  painResponse: string[];
  appetite: string[];
}

export function asList(value: string | string[] | undefined | null): string[] {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).filter(Boolean);
}

export interface QuickSymptomChip {
  id: string;
  label: string;
  template: string;
  category: TriageCategory;
  urgentTag?: boolean;
}

export const QUICK_SYMPTOM_CHIPS: QuickSymptomChip[] = [
  {
    id: "chip-car-accident",
    label: "車禍／高處墜落／撞擊外傷",
    template: "剛發生車禍撞擊（或高處墜落／嚴重外力撞擊），擔心有深層受傷。",
    category: "trauma",
    urgentTag: true,
  },
  {
    id: "chip-urinary",
    label: "排尿異常／蹲砂盆無尿",
    template: "頻繁進出貓砂盆或廁所，排尿困難或沒有尿液排出。",
    category: "urinary",
    urgentTag: true,
  },
  {
    id: "chip-resp",
    label: "呼吸急促／張口呼吸",
    template: "呼吸明顯變快費力，或出現張口呼吸。",
    category: "respiratory",
    urgentTag: true,
  },
  {
    id: "chip-seizure",
    label: "抽搐／倒地／意識改變",
    template: "出現肢體抽搐、倒地或突然意識呆滯。",
    category: "seizure_neuro",
    urgentTag: true,
  },
  {
    id: "chip-paralysis",
    label: "後肢癱瘓／走路異常",
    template: "突然後腳無力、拖行或無法站立。",
    category: "paralysis_gait",
  },
  {
    id: "chip-bleeding",
    label: "吐血／血便／黑便",
    template: "嘔吐物帶有血色、咖啡渣樣，或排便帶血／呈全黑柏油狀。",
    category: "hematemesis_bleeding",
  },
  {
    id: "chip-toxin",
    label: "誤食毒物／藥物／百合巧克力",
    template: "疑似誤食巧克力、百合花、木糖醇或人類藥物。",
    category: "toxin",
  },
  {
    id: "chip-fb",
    label: "吞入異物（線／骨頭／玩具）",
    template: "疑似吞入線狀物、骨頭、玩具或尖銳異物。",
    category: "foreign_body",
  },
  {
    id: "chip-eye",
    label: "眼部突發紅腫／睜不開",
    template: "眼睛突然緊閉睜不開、明顯紅腫或流淚。",
    category: "eye",
  },
  {
    id: "chip-gi",
    label: "反覆嘔吐／腹瀉／腹脹",
    template: "短時間內多次嘔吐、軟便腹瀉或腹部鼓脹。",
    category: "gi_distress",
  },
  {
    id: "chip-other",
    label: "其他異常狀況",
    template: "",
    category: "other",
  },
];

/**
 * Pure toggle helper for emergency symptom quick buttons:
 * Clicking an unselected chip adds its phrase ONCE; clicking an active chip removes its phrase cleanly.
 * Guarantees zero duplicate text insertion on repeated clicks!
 */
export function toggleQuickSymptomChip(
  currentText: string,
  selectedChipIds: string[],
  chipId: string
): { nextText: string; nextChipIds: string[] } {
  const chip = QUICK_SYMPTOM_CHIPS.find((c) => c.id === chipId);
  if (!chip) return { nextText: currentText, nextChipIds: selectedChipIds };

  const alreadySelected = selectedChipIds.includes(chipId);
  if (alreadySelected) {
    const nextChipIds = selectedChipIds.filter((id) => id !== chipId);
    let cleaned = currentText;
    if (chip.template) {
      cleaned = cleaned.split(chip.template).join(" ").replace(/\s{2,}/g, " ").trim();
    }
    return { nextText: cleaned, nextChipIds };
  }

  const nextChipIds = [...selectedChipIds, chipId];
  if (!chip.template) {
    return { nextText: currentText, nextChipIds };
  }
  if (currentText.includes(chip.template)) {
    return { nextText: currentText, nextChipIds };
  }
  const nextText = currentText.trim()
    ? `${currentText.trim()} ${chip.template}`
    : chip.template;
  return { nextText, nextChipIds };
}

export interface TriageInput {
  pet: PetProfile;
  activeMeds: Medication[];
  symptomText: string;
  otherComplaintNote?: string;
  otherSectionNotes?: Record<string, string>;
  category: TriageCategory;
  extraCategories?: TriageCategory[];
  answers: Record<string, string | string[]>;
  vitals: VitalSignsSelection;
  temperatureC?: number;
  restingRR?: number;
  hasMedia: boolean;
  mediaNote?: string;
  recentChronicSnapshot?: string;
  includeDemoClinics?: boolean;
  eccYesIds?: string[];
  eccToxinIds?: string[];
  labValues?: { code: string; value: number; unit?: string }[];
}

export const EMPTY_VITALS: VitalSignsSelection = {
  mentation: [],
  breathing: [],
  mucousMembrane: [],
  painResponse: [],
  appetite: [],
};

export const ATOMIC_VITAL_QUESTIONS: {
  key: keyof VitalSignsSelection;
  label: string;
  options: { label: string; value: string; risk: number; redFlag?: boolean; catOnlyRedFlag?: boolean }[];
}[] = [
  {
    key: "mentation",
    label: "意識與精神狀態（可複選）",
    options: [
      { label: "清醒正常", value: "清醒正常", risk: 0 },
      { label: "明顯焦躁不安", value: "明顯焦躁不安", risk: 2 },
      { label: "精神低落／嗜睡", value: "精神低落／嗜睡", risk: 2 },
      { label: "極度虛弱／反應遲鈍", value: "極度虛弱／反應遲鈍", risk: 6, redFlag: true },
      { label: "昏迷／意識喪失", value: "昏迷／意識喪失", risk: 10, redFlag: true },
    ],
  },
  {
    key: "breathing",
    label: "呼吸狀態（可複選）",
    options: [
      { label: "呼吸平穩", value: "呼吸平穩", risk: 0 },
      { label: "呼吸變快／起伏變大", value: "呼吸變快／胸腹起伏變大", risk: 4 },
      { label: "張口呼吸", value: "張口呼吸", risk: 5, catOnlyRedFlag: true },
      { label: "明顯呼吸費力／伸頸喘氣", value: "明顯呼吸費力／伸頸喘氣", risk: 10, redFlag: true },
    ],
  },
  {
    key: "mucousMembrane",
    label: "牙齦／黏膜顏色（可複選）",
    options: [
      { label: "粉紅正常", value: "牙齦粉紅正常", risk: 0 },
      { label: "蒼白／發白", value: "牙齦蒼白發白", risk: 9, redFlag: true },
      { label: "發紫／發藍（發紺）", value: "黏膜發紫發紺", risk: 10, redFlag: true },
      { label: "鮮紅充血或泛黃", value: "黏膜異常充血或泛黃", risk: 6 },
      { label: "未查看／不確定", value: "牙齦未查看", risk: 1 },
    ],
  },
  {
    key: "painResponse",
    label: "疼痛／觸碰反應（可複選）",
    options: [
      { label: "無明顯異常", value: "無明顯疼痛反應", risk: 0 },
      { label: "抗拒觸碰特定部位", value: "抗拒觸碰特定部位", risk: 2 },
      { label: "低鳴／弓背保護腹部", value: "低鳴／弓背保護", risk: 4 },
      { label: "持續哀嚎／劇烈痛苦", value: "持續劇烈哀嚎痛苦", risk: 8, redFlag: true },
    ],
  },
  {
    key: "appetite",
    label: "食慾與飲水（可複選）",
    options: [
      { label: "正常", value: "食慾飲水正常", risk: 0 },
      { label: "食慾減少", value: "食慾減少", risk: 1 },
      { label: "完全拒食／不喝水", value: "完全拒食或不喝水", risk: 3 },
      { label: "尚未到餵食時間", value: "尚未觀察進食", risk: 0 },
    ],
  },
];

export const TRIAGE_PRESET_SCENARIOS = [
  {
    id: "sc-car-accident",
    tag: "車禍創傷紅燈",
    tone: "red" as const,
    label: "車禍擦撞後驚嚇喘氣・外表無明顯大傷口",
    petId: "pet-odi",
    category: "trauma" as const,
    symptomText: "剛散步時遭遇機車車禍擦撞，目前站得起來但一直發抖喘氣，外觀只有後腿小擦傷，擔心有看不見的深層受傷。",
    mediaNote: "後肢擦傷與呼吸起伏 10 秒短片",
  },
  {
    id: "sc-urinary",
    tag: "紅燈示範",
    tone: "red" as const,
    label: "公貓夜間蹲砂盆無尿排出",
    petId: "pet-pudding",
    category: "urinary" as const,
    symptomText: "凌晨 01:30 開始頻繁進出貓砂盆超過 6 次，每次蹲很久但完全沒有尿液結塊，伴隨低鳴與舔舐下腹。",
    mediaNote: "貓砂盆無尿結塊照片 ＋ 12 秒行為短片",
  },
  {
    id: "sc-hypo",
    tag: "慢性病聯動",
    tone: "red" as const,
    label: "糖尿病貓注射後無力搖晃",
    petId: "pet-mochi",
    category: "seizure_neuro" as const,
    symptomText: "早上施打胰島素後中午突然走路搖晃、精神極差、呼喚不太回應。",
    mediaNote: "10 秒步態不穩短片",
  },
  {
    id: "sc-eye",
    tag: "眼科急症",
    tone: "red" as const,
    label: "右眼突發紅腫緊閉流淚",
    petId: "pet-pudding",
    category: "eye" as const,
    symptomText: "剛剛突然抓眼睛，現在右眼完全睜不開、眼白明顯紅腫而且一直流眼淚。",
    mediaNote: "右眼近拍照片（清晰對焦）",
  },
  {
    id: "sc-toxin",
    tag: "毒理高敏",
    tone: "red" as const,
    label: "誤食黑巧克力／百合暴露",
    petId: "pet-odi",
    category: "toxin" as const,
    symptomText: "大約 30 分鐘前偷吃到桌上的黑巧克力，目前還沒吐但很擔心。",
    mediaNote: "包裝成分表照片",
  },
  {
    id: "sc-mild-gi",
    tag: "綠燈示範",
    tone: "green" as const,
    label: "單次吐毛球・活動力如常",
    petId: "pet-pudding",
    category: "gi_distress" as const,
    symptomText: "剛剛吐了一小坨毛球與透明口水，吐完馬上又跑去玩耍也想吃零食。",
    mediaNote: "嘔吐物照片",
  },
];

export const CATEGORY_LABELS: Record<TriageCategory, string> = {
  trauma: "車禍／高處墜樓／創傷外傷評估",
  urinary: "排尿困難／泌尿系統評估",
  respiratory: "呼吸系統急症評估",
  seizure_neuro: "抽搐／意識與平衡異常",
  paralysis_gait: "神經運動異常（癱瘓／步態／肢體無力）",
  hematemesis_bleeding: "吐血／血便／出血評估",
  toxin: "毒物／藥物／危險食物暴露",
  foreign_body: "疑似異物吞食評估",
  eye: "急性眼部異常評估",
  gi_distress: "消化道嘔吐／腹瀉／腹脹評估",
  reproductive: "生殖系統／難產評估",
  derm_allergy: "急性過敏／腫脹／皮膚急症",
  other: "其他主訴／複合特殊狀況",
  general: "一般異常評估",
};

export function detectCategories(text: string): TriageCategory[] {
  const lower = text.toLowerCase();
  const matched: TriageCategory[] = [];
  if (
    /車禍|车祸|被車撞|被车撞|擦撞|汽車|汽车|機車|机车|墜樓|坠楼|高處墜落|高处坠落|高處摔|高处摔|高處掉|高处掉|(?:從|从)[^，。！？、；]{0,6}(?:陽台|阳台|樓上|楼上|窗戶|窗户|窗台|窗邊|窗边|頂樓|顶楼|屋頂|屋顶|高處|高处|高樓|高楼|樓梯|楼梯|貓跳台|猫跳台|\d+[樓楼]|[二三四五六七八九十兩两][樓楼])[^，。！？、；]{0,4}(?:掉|摔|跌|墜|坠)|(?:陽台|阳台|樓上|楼上|窗戶|窗户|窗台|窗邊|窗边|頂樓|顶楼|屋頂|屋顶|高處|高处|高樓|高楼|貓跳台|猫跳台|\d+[樓楼]|[二三四五六七八九十兩两][樓楼])[^。！？；]{0,8}(?:掉下|摔下|跌下|跌落|摔落|墜落|坠落)|摔下[樓楼]|掉下[樓楼]|跌下[樓楼]|撞到車|撞到车|咬傷|咬伤|骨折|大傷口|大伤口|燙傷|烫伤|燒傷|烧伤|壓傷|压伤|外傷|外伤/.test(
      lower
    )
  ) {
    matched.push("trauma");
  }
  if (
    /癱瘓|癱|後腳|後肢|前腳|前肢|(?:後腿|前腿)[^，。！？、；]{0,6}(?:無力|沒力|使不上力|站不起|撐不起|拖|癱|軟|不能動|動不了|不會動|不負重|抬不起|跛|瘸)|拖腳|拖著走|用拖的|拖行|無法站|站不起|站不穩|跛|瘸|不能走|走不動|軟腳|腿軟|脊椎|背痛/.test(
      lower
    )
  ) {
    matched.push("paralysis_gait");
  }
  if (
    /抽搐|抽動|癲癇|發作|昏倒|昏厥|昏迷|昏過去|暈倒|暈過去|叫不醒|失去意識|沒意識|意識喪失|歪頭|斜頸|眼球震顫|眼震|轉圈|呆滯|抽筋|無力搖晃|搖晃/.test(
      lower
    )
  ) {
    matched.push("seizure_neuro");
  }
  if (/喘|呼吸|張口|舌頭發紫|發紺|發紫|胸腹|窒息|嗆到|咳不停|呼吸音|哮鳴/.test(lower)) {
    matched.push("respiratory");
  }
  if (/吐血|咳血|咖啡渣|血便|黑便|柏油|大出血|流血|出血|流鼻血|血塊|瘀斑|瘀血/.test(lower)) {
    matched.push("hematemesis_bleeding");
  }
  if (
    /異物|异物|吞了|吞入|吞下|吃進|吃进|咬斷|咬断|釣魚線|钓鱼线|魚線|鱼线|牙線|牙线|耳機線|耳机线|充電線|充电线|電線|电线|毛線|毛线|縫衣線|缝衣线|縫線|缝线|線頭|线头|線狀|线状|髮圈|发圈|橡皮筋|繩|绳|玩具|布塊|布块|襪子|袜子|塑膠|塑料|骨頭|骨头|魚刺|鱼刺|針|针|玻璃|電池|电池|磁鐵|磁铁|卡喉|噎到/.test(
      lower
    )
  ) {
    matched.push("foreign_body");
  }
  if (
    /百合|巧克力|葡萄|藥|药|止痛|普拿疼|布洛芬|退燒|退烧|感冒|安眠|殺蟲|杀虫|誤食|误食|清潔劑|清洁剂|中毒|洋蔥|洋葱|大蒜|木糖醇|防凍液|防冻液|老鼠藥|老鼠药|農藥|农药|精油|咖啡|葡萄乾|葡萄干/.test(
      lower
    )
  ) {
    matched.push("toxin");
  }
  if (/尿|砂盆|蹲|血尿|滴尿|膀胱|憋尿/.test(lower)) {
    matched.push("urinary");
  }
  if (/眼|瞳孔|失明|看不見|撞到東西|角膜|眼白|睜不開|流淚|瞇眼|白濁|眼球/.test(lower)) {
    matched.push("eye");
  }
  if (/生產|難產|分娩|懷孕|陰部|流膿|子宮|乳腺/.test(lower)) {
    matched.push("reproductive");
  }
  if (/臉腫|眼皮腫|臉.{0,8}腫|眼皮.{0,8}腫|嘴唇.{0,6}腫|腫成|水腫|過敏|蕁麻疹|腫起來|紅疹|腫塊|化膿|蜂螫|蚊蟲咬/.test(lower)) {
    matched.push("derm_allergy");
  }
  if (/吐|嘔|乾嘔|拉肚子|軟便|偏軟.{0,4}便|稀便|拉稀|水便|腹瀉|水瀉|脹氣|肚子大|肚子脹|腹脹/.test(lower)) {
    matched.push("gi_distress");
  }
  return matched.length ? matched : ["general"];
}

export function detectCategory(text: string): TriageCategory {
  return detectCategories(text)[0];
}

export function getMultiCategoryQuestions(
  categories: TriageCategory[],
  pet: PetProfile
): TriageQuestion[] {
  const seen = new Set<string>();
  const combined: TriageQuestion[] = [];
  for (const cat of categories) {
    for (const q of getDynamicQuestions(cat, pet)) {
      if (!seen.has(q.id)) {
        seen.add(q.id);
        combined.push({ ...q, multiSelect: true, allowOther: true });
      }
    }
  }
  return combined;
}

export function getDynamicQuestions(category: TriageCategory, pet: PetProfile): TriageQuestion[] {
  const durationQ: TriageQuestion = {
    id: "duration",
    question: "症狀大約持續多久了？",
    options: [
      { label: "1 小時內（剛發生）", value: "1 小時內", riskWeight: 1 },
      { label: "1–6 小時", value: "1–6 小時", riskWeight: 2 },
      { label: "6–24 小時", value: "6–24 小時", riskWeight: 3 },
      { label: "超過 24 小時", value: "超過 24 小時", riskWeight: 3 },
      { label: "不確定開始時間", value: "開始時間不確定", riskWeight: 2 },
    ],
  };

  switch (category) {
    case "trauma":
      return [
        {
          id: "traumaMechanism",
          question: "受傷機制與外力狀況（可複選）？",
          options: [
            { label: "車禍撞擊／擦撞（含汽機車，即使外表看似正常）", value: "車禍高能量撞擊", riskWeight: 10 },
            { label: "高處墜樓或重物壓傷", value: "高處墜樓或重物壓傷", riskWeight: 10 },
            { label: "遭其他動物咬傷胸腹部或頸部", value: "胸腹／頸部咬傷", riskWeight: 9 },
            { label: "四肢外傷、跛行或懷疑骨折／脫臼", value: "肢體外傷或疑似骨折", riskWeight: 7 },
            { label: "表層小擦傷或抓傷", value: "表層輕微外傷", riskWeight: 1 },
          ],
        },
        {
          id: "traumaBleeding",
          question: "傷口與體表出血控制狀況（可複選）？",
          options: [
            { label: "外觀無明顯出血，但受撞擊後喘氣／發抖", value: "外觀無大出血但受撞擊需防內出血", riskWeight: 6 },
            { label: "無明顯出血或表淺已止血", value: "無活動性出血", riskWeight: 0 },
            { label: "持續滲血需加壓包紮", value: "持續滲血", riskWeight: 6 },
            { label: "大量噴射或湧出鮮血／傷口深見組織", value: "大量活動性出血或深部創傷", riskWeight: 10 },
          ],
        },
        durationQ,
      ];

    case "paralysis_gait":
      return [
        {
          id: "limbScope",
          question: "受影響的肢體範圍（可複選）？",
          options: [
            { label: "單一肢體不敢著地或跛行", value: "單肢跛行／不負重", riskWeight: 3 },
            { label: "雙後肢無力、拖行或完全癱瘓", value: "雙後肢無力或癱瘓", riskWeight: 8 },
            { label: "四肢皆無力或完全無法起身", value: "四肢癱瘓無法起身", riskWeight: 10 },
            { label: "走路搖晃但四肢仍可交替站立", value: "步態不穩但尚可站立", riskWeight: 5 },
          ],
        },
        {
          id: "onsetSpeed",
          question: "發生的速度？",
          options: [
            { label: "突然發生（數分鐘至數小時內）", value: "急性突發", riskWeight: 5 },
            { label: "漸進惡化（數天至數週）", value: "漸進惡化", riskWeight: 2 },
            { label: "不確定（剛回家才發現）", value: "發生速度不明", riskWeight: 4 },
          ],
        },
        {
          id: "pawPerfusion",
          question: "觸摸癱瘓／異常肢體的肉墊溫度與顏色（周邊循環觀察）？",
          options: [
            { label: "肉墊溫暖、顏色與其他腳一致", value: "肢端溫暖色澤正常", riskWeight: 0 },
            { label: "肉墊明顯冰冷、蒼白或發紫", value: "肢端冰冷／蒼白發紫", riskWeight: 10 },
            { label: "尚未觸摸確認", value: "未檢查肢端溫度", riskWeight: 2 },
          ],
        },
        {
          id: "bladderControl",
          question: "目前的排尿狀態是否受影響？",
          options: [
            { label: "仍可正常自主排尿", value: "排尿正常", riskWeight: 0 },
            { label: "無法排尿或出現漏尿／失禁", value: "排尿困難或失禁", riskWeight: 6 },
            { label: "尚未觀察到排尿", value: "尚未觀察排尿", riskWeight: 1 },
          ],
        },
      ];

    case "seizure_neuro":
      return [
        {
          id: "neuroEvent",
          question: "目前觀察到的神經表現型態（可複選）？",
          options: [
            { label: "正在抽搐中或單次抽搐超過 5 分鐘", value: "持續抽搐超過 5 分鐘", riskWeight: 10 },
            { label: "24 小時內發生 2 次以上抽搐（叢集）", value: "24h 內多次叢集發作", riskWeight: 9 },
            { label: "單次短暫抽搐（<3 分鐘）已停止", value: "單次短暫抽搐已停止", riskWeight: 4 },
            { label: "歪頭、眼球快速左右跳動或原地轉圈", value: "前庭症狀（歪頭／眼震／轉圈）", riskWeight: 5 },
            { label: "突然暈倒或走路搖晃（無抽搐）", value: "突發昏厥或步態搖晃", riskWeight: 7 },
          ],
        },
        {
          id: "postIctal",
          question: "發作結束後的恢復情況？",
          options: [
            { label: "已完全恢復清醒互動", value: "已恢復清醒", riskWeight: 0 },
            { label: "仍呆滯、撞牆或暫時看不見", value: "發作後意識尚未完全恢復", riskWeight: 5 },
            { label: "發作間隔中完全沒有恢復意識", value: "發作間未恢復意識", riskWeight: 10 },
            { label: "目前仍在持續異常中", value: "持續異常中", riskWeight: 8 },
          ],
        },
        durationQ,
      ];

    case "respiratory":
      return [
        {
          id: "respEffort",
          question: "安靜休息時的胸腹呼吸費力程度（可複選）？",
          options: [
            { label: "胸腹起伏平順，無費力感", value: "休息時起伏平順", riskWeight: 0 },
            { label: "呼吸明顯加快（超過 40 次／分）", value: "休息呼吸急促 >40/分", riskWeight: 6 },
            { label: "腹部用力起伏、伸長脖子或無法趴下休息", value: "嚴重呼吸窘迫姿勢", riskWeight: 10 },
          ],
        },
        {
          id: "respSound",
          question: "是否伴隨異常呼吸音或咳嗽（可複選）？",
          options: [
            { label: "無明顯雜音", value: "無呼吸雜音", riskWeight: 0 },
            { label: "間歇咳嗽（類似清喉嚨或乾咳）", value: "間歇咳嗽", riskWeight: 2 },
            { label: "尖銳吸氣喘鳴音、濕囉音或咳出粉紅泡沫", value: "異常吸氣喘鳴或濕音", riskWeight: 8 },
          ],
        },
        durationQ,
      ];

    case "hematemesis_bleeding":
      return [
        {
          id: "bleedSource",
          question: "出血的來源部位（可複選）？",
          options: [
            { label: "嘔吐物含鮮血或暗紅血塊", value: "嘔吐帶鮮血／血塊", riskWeight: 8 },
            { label: "嘔吐物呈深褐色咖啡渣樣", value: "嘔吐物呈咖啡渣樣", riskWeight: 8 },
            { label: "糞便帶鮮血或呈現瀝青樣全黑便", value: "鮮血便或瀝青樣黑便", riskWeight: 7 },
            { label: "口腔、鼻腔或皮膚出現出血／瘀斑", value: "鼻腔／口腔／體表出血", riskWeight: 7 },
          ],
        },
        {
          id: "bleedVolume",
          question: "出血量與頻率？",
          options: [
            { label: "僅偶爾少量血絲（1 次）", value: "單次少量血絲", riskWeight: 2 },
            { label: "反覆出現 2 次以上或有血塊", value: "反覆出血或含血塊", riskWeight: 7 },
            { label: "大量鮮血或持續流血無法止住", value: "大量或持續性出血", riskWeight: 10 },
          ],
        },
        {
          id: "bleedHistory",
          question: "近期是否曾服用止痛消炎藥（NSAIDs）、類固醇，或有誤食異物／老鼠藥可能？",
          options: [
            { label: "否，完全沒有", value: "無相關用藥或暴露史", riskWeight: 0 },
            { label: "是，近期有服用消炎止痛藥或類固醇", value: "近期有 NSAIDs／類固醇用藥史", riskWeight: 4 },
            { label: "是，高度懷疑接觸老鼠藥或尖銳異物", value: "疑似接觸抗凝血物或尖銳異物", riskWeight: 8 },
            { label: "不確定", value: "暴露史不確定", riskWeight: 2 },
          ],
        },
        durationQ,
      ];

    case "foreign_body":
      return [
        {
          id: "fbType",
          question: "疑似吞入的異物特性（可複選）？",
          options: [
            { label: "尖銳物（碎玻璃、針、尖銳骨頭、魚刺）", value: "尖銳異物", riskWeight: 9 },
            { label: "線狀物（縫衣線、毛線、髮圈、塑膠繩）", value: "線狀異物", riskWeight: 8 },
            { label: "電池、磁鐵、硬幣或化學包", value: "電池／磁鐵／腐蝕性異物", riskWeight: 10 },
            { label: "布料、玩具塊、果核或其他鈍物", value: "一般固體異物", riskWeight: 5 },
          ],
        },
        {
          id: "fbSwallow",
          question: `${pet.name} 目前是否有卡喉、反覆乾嘔或無法吞嚥口水？`,
          options: [
            { label: "是，不斷用爪抓嘴、反覆作嘔或大量流口水", value: "明顯卡喉／無法吞嚥", riskWeight: 9 },
            { label: "偶爾嘔吐但未見卡喉", value: "偶爾嘔吐無卡喉", riskWeight: 4 },
            { label: "目前外觀尚無異常", value: "暫無明顯外顯症狀", riskWeight: 1 },
          ],
        },
        durationQ,
      ];

    case "toxin":
      return [
        {
          id: "toxinClass",
          question: "接觸或誤食的物質分類（可複選）？",
          options: [
            { label: "百合花（貓極危）、防凍液、老鼠藥、殺蟲劑", value: "極高毒性物質暴露", riskWeight: 10 },
            { label: "人類處方藥／成藥（止痛藥、感冒藥、安眠藥）", value: "人類藥物暴露", riskWeight: 9 },
            { label: "黑巧克力、葡萄／葡萄乾、木糖醇、洋蔥大蒜", value: "高風險食物暴露", riskWeight: 8 },
            { label: "毒蛇、蟾蜍或毒蜂螫咬", value: "毒蛇／蟾蜍／毒蟲暴露", riskWeight: 10 },
            { label: "不明物質（成分無法確認）", value: "不明物質暴露", riskWeight: 6 },
          ],
        },
        {
          id: "toxinElapsed",
          question: "距離暴露大約經過多久？",
          options: [
            { label: "2 小時內（急診黃金評估期）", value: "暴露後 2 小時內", riskWeight: 4 },
            { label: "2–6 小時", value: "暴露後 2–6 小時", riskWeight: 3 },
            { label: "超過 6 小時", value: "暴露超過 6 小時", riskWeight: 3 },
            { label: "不確定時間", value: "暴露時間不明", riskWeight: 4 },
          ],
        },
      ];

    case "urinary":
      return [
        {
          id: "urineVolume",
          question: "目前實際排出的尿量觀察（可複選）？",
          options: [
            { label: "完全沒有尿（空蹲無尿塊）", value: "完全無尿排出", riskWeight: 9 },
            { label: "僅滴出數滴或極小尿塊", value: "僅滴出極少量尿液", riskWeight: 7 },
            { label: "次數變多但每次仍有尿量", value: "頻尿但有尿排出", riskWeight: 3 },
            { label: "多寵家庭不確定有無排尿", value: "不確定是否排尿", riskWeight: 5 },
          ],
        },
        {
          id: "urineColor",
          question: "尿液顏色觀察？",
          options: [
            { label: "淡黃清澈", value: "尿色正常", riskWeight: 0 },
            { label: "粉紅、暗紅或可見血絲血塊", value: "肉眼可見血尿", riskWeight: 5 },
            { label: "未見尿液無法判斷", value: "無尿可判斷色澤", riskWeight: 2 },
          ],
        },
        durationQ,
      ];

    case "eye":
      return [
        {
          id: "eyeAppearance",
          question: "眼球外觀與開閉狀態（可複選）？",
          options: [
            { label: "眼球脫出、穿刺外傷或明顯出血", value: "眼球外傷／脫出／出血", riskWeight: 10 },
            { label: "眼球混濁發白、瞳孔異常放大或突然撞東西", value: "角膜混濁／瞳孔異常／失明", riskWeight: 9 },
            { label: "緊閉睜不開、劇烈瞇眼或眼白劇紅", value: "劇烈瞇眼睜不開／眼白紅腫", riskWeight: 6 },
            { label: "輕微流淚或分泌物，仍可正常睜眼", value: "輕微流淚可正常睜眼", riskWeight: 1 },
          ],
        },
        durationQ,
      ];

    case "gi_distress":
      return [
        {
          id: "giFreq",
          question: "本次嘔吐或腹瀉的觀察次數？",
          options: [
            { label: "僅 1 次", value: "單次發作（1 次）", riskWeight: 0 },
            { label: "2–3 次", value: "反覆 2–3 次", riskWeight: 3 },
            { label: "4 次以上或每小時反覆發作", value: "頻繁發作 4 次以上", riskWeight: 7 },
            { label: "不確定次數", value: "次數不確定", riskWeight: 3 },
          ],
        },
        {
          id: "giWater",
          question: "喝水後的反應？",
          options: [
            { label: "喝水後可留住未吐", value: "可正常喝水未吐", riskWeight: 0 },
            { label: "一喝水就吐出", value: "喝水即吐", riskWeight: 6 },
            { label: "尚未嘗試飲水", value: "尚未飲水", riskWeight: 1 },
          ],
        },
        {
          id: "giAbdomen",
          question: "腹部外觀與乾嘔觀察？",
          options: [
            { label: "腹部柔軟、無反覆空乾嘔", value: "腹部外觀正常", riskWeight: 0 },
            { label: "腹部明顯鼓脹變硬，或反覆空乾嘔吐不出東西", value: "腹部鼓脹／反覆空乾嘔", riskWeight: 10 },
            { label: "不確定", value: "腹部狀態不確定", riskWeight: 2 },
          ],
        },
        durationQ,
      ];

    case "reproductive":
      return [
        {
          id: "reproSign",
          question: "觀察到的生殖系統現象（可複選）？",
          options: [
            { label: "用力陣痛超過 30 分鐘仍無胎兒產出，或產出間距超過 2 小時", value: "疑似難產警戒", riskWeight: 10 },
            { label: "未絕育母犬／母貓陰部流出膿樣、血樣或惡臭分泌物", value: "陰部異常膿血分泌物", riskWeight: 8 },
            { label: "乳腺紅腫熱痛", value: "乳腺局部紅腫", riskWeight: 4 },
          ],
        },
        durationQ,
      ];

    case "derm_allergy":
      return [
        {
          id: "allergyScope",
          question: "腫脹或皮膚變化的範圍（可複選）？",
          options: [
            { label: "臉部、嘴唇、眼皮急速腫脹，或全身冒出大量膨疹", value: "急性臉部腫脹／全身蕁麻疹", riskWeight: 7 },
            { label: "局部小範圍紅疹、抓癢或局部腫塊", value: "局部皮膚紅疹／腫塊", riskWeight: 2 },
            { label: "傷口化膿滲液或明顯異味", value: "局部化膿滲液", riskWeight: 4 },
          ],
        },
        durationQ,
      ];

    case "other":
    default:
      return [
        {
          id: "genFreq",
          question: `${pet.name} 這個異常出現的頻率或型態（可複選）？`,
          options: [
            { label: "僅發生 1 次", value: "僅發生 1 次", riskWeight: 0 },
            { label: "2–3 次", value: "發生 2–3 次", riskWeight: 2 },
            { label: "持續存在或反覆超過 3 次", value: "持續存在或超過 3 次", riskWeight: 5 },
            { label: "行為或外觀與平常完全不同", value: "行為或外觀明顯異常", riskWeight: 4 },
            { label: "不確定", value: "次數不確定", riskWeight: 2 },
          ],
        },
        {
          id: "genTrend",
          question: "這段期間的變化趨勢？",
          options: [
            { label: "已逐漸緩解", value: "逐漸緩解", riskWeight: 0 },
            { label: "維持原狀未改善", value: "維持原狀", riskWeight: 2 },
            { label: "明顯持續惡化", value: "明顯惡化", riskWeight: 6 },
          ],
        },
        durationQ,
      ];
  }
}

export function evaluateTriageRuleEngine(input: TriageInput): SoapHandover {
  const {
    pet,
    activeMeds,
    symptomText,
    otherComplaintNote = "",
    otherSectionNotes = {},
    category,
    extraCategories = [],
    answers,
    vitals,
    temperatureC,
    restingRR,
    hasMedia,
    mediaNote,
    recentChronicSnapshot,
    includeDemoClinics = false,
    eccYesIds = [],
    eccToxinIds = [],
    labValues = [],
  } = input;

  const allCategories = Array.from(new Set<TriageCategory>([category, ...extraCategories]));

  let score = 0;
  let hardRedFlag = false;
  const triggerReasons: string[] = [];
  const firstAidWarnings: string[] = [];

  // 1. Score all matched category-specific atomic answers (supports multi-select!)
  const questions = getMultiCategoryQuestions(allCategories, pet);
  for (const q of questions) {
    for (const pickedVal of asList(answers[q.id])) {
      const opt = q.options.find((o) => o.value === pickedVal);
      if (!opt) continue;
      score += opt.riskWeight;
      if (opt.riskWeight >= 8) {
        hardRedFlag = true;
        triggerReasons.push(`高危紅燈條件：${opt.value}`);
      }
    }
  }

  // 1b. Objective numeric vital measurements
  if (typeof temperatureC === "number" && !Number.isNaN(temperatureC)) {
    if (temperatureC >= 40.0 || temperatureC <= 37.0) {
      hardRedFlag = true;
      score += 8;
      triggerReasons.push(`客觀體溫異常紅燈：${temperatureC} ℃（犬貓正常約 38.0–39.2 ℃）`);
    } else if (temperatureC >= 39.5 || temperatureC < 37.5) {
      score += 4;
      triggerReasons.push(`客觀體溫偏離正常：${temperatureC} ℃`);
    }
  }
  if (typeof restingRR === "number" && !Number.isNaN(restingRR)) {
    if (restingRR >= 45) {
      hardRedFlag = true;
      score += 8;
      triggerReasons.push(`休息呼吸次數過快紅燈：${restingRR} 次／分（正常熟睡通常 <30 次／分）`);
    } else if (restingRR > 32) {
      score += 4;
      triggerReasons.push(`休息呼吸次數偏高：${restingRR} 次／分`);
    }
  }

  // 2. Score each independent Vital Sign row separately
  for (const vq of ATOMIC_VITAL_QUESTIONS) {
    for (const pickedVal of asList(vitals[vq.key])) {
      const opt = vq.options.find((o) => o.value === pickedVal);
      if (!opt) continue;
      score += opt.risk;
      if (opt.redFlag) {
        hardRedFlag = true;
        triggerReasons.push(`生命徵象紅燈：${vq.label.replace(/（.*）/, "")}呈現「${opt.value}」`);
      }
      if (opt.catOnlyRedFlag && pet.species === "cat") {
        hardRedFlag = true;
        score += 6;
        triggerReasons.push("貓咪專屬紅燈條件：貓出現張口呼吸屬高度呼吸窘迫警戒");
      }
    }
  }

  // 3. Syndrome-specific clinical guardrails & safe first-aid rules
  const extraOtherLines = [
    otherComplaintNote.trim(),
    ...Object.values(otherSectionNotes).map((s) => s.trim()),
  ].filter(Boolean);

  const combinedText = [
    symptomText,
    ...extraOtherLines,
    ...Object.values(answers).flatMap((v) => asList(v)),
    ...Object.values(vitals).flatMap((v) => asList(v)),
  ].join(" ");

  if (allCategories.includes("trauma") || /車禍|被車撞|擦撞|墜樓|重物壓傷/.test(combinedText)) {
    if (/車禍|被車撞|擦撞|墜樓|高能量|重物壓傷/.test(combinedText)) {
      hardRedFlag = true;
      triggerReasons.push("高能量創傷紅燈：車禍撞擊或高處墜落即使外表無明顯大傷口，仍可能存在看不見的深層胸腹或頭部受傷風險，須立即由獸醫師檢查");
    }
    firstAidWarnings.push("車禍／外傷搬運請使用硬板、硬紙箱或外出籠平穩水平托起，切勿懸空抱起折彎脊椎。");
    firstAidWarnings.push("因驚嚇疼痛可能反射性咬人，移動前可用毛巾輕柔保護頭部（但呼吸吃力時切勿遮住口鼻）；若有異物刺入切勿自行拔出。");
  }

  if (allCategories.includes("paralysis_gait")) {
    if (/雙後肢無力或癱瘓|四肢癱瘓|肢端冰冷/.test(combinedText)) {
      hardRedFlag = true;
      if (pet.species === "cat" && /肢端冰冷/.test(combinedText)) {
        triggerReasons.push("貓咪高危紅燈：突發後肢癱瘓合併肢端冰冷／蒼白發紫，須立即急診評估周邊循環與止痛");
      }
      firstAidWarnings.push("移動時請以平穩硬板或雙手托住胸腹與臀部，盡量減少脊椎彎折與劇烈晃動。");
      firstAidWarnings.push("切勿自行餵食未經獸醫師開立之藥物，也不要任意推拿或熱敷患肢。");
    }
  }

  if (allCategories.includes("hematemesis_bleeding")) {
    if (/吐血|咖啡渣|大量|持續|反覆出血/.test(combinedText)) {
      hardRedFlag = true;
      firstAidWarnings.push("請先暫停餵食與飲水，切勿自行催吐或餵食牛奶與任何未經醫師指示之藥物。");
      firstAidWarnings.push("請拍照留存嘔吐物或血便色澤與估算量，到院時提供獸醫師參考。");
    }
  }

  if (allCategories.includes("foreign_body")) {
    if (/尖銳|線狀|電池|磁鐵|卡喉/.test(combinedText)) {
      hardRedFlag = true;
      firstAidWarnings.push("切勿自行催吐或拉扯露出口腔／肛門的線狀物，避免造成食道或腸道嚴重撕裂。");
    }
  }

  if (allCategories.includes("urinary") && pet.species === "cat" && pet.sex === "male" && /完全無尿|僅滴出/.test(combinedText)) {
    hardRedFlag = true;
    triggerReasons.push("公貓高危紅燈：反覆排尿困難且無尿或僅滴出數滴");
  }

  if (allCategories.includes("toxin")) {
    firstAidWarnings.push("未經獸醫師指示切勿自行催吐，出發時請攜帶物質外包裝或成分表照片。");
  }

  if (allCategories.includes("eye")) {
    firstAidWarnings.push("請立即配戴頭套防止抓揉眼睛，切勿自行點用先前殘留或未經本次醫師開立之眼藥水。");
  }

  if (allCategories.includes("respiratory") || /張口呼吸|呼吸費力|發紺/.test(combinedText)) {
    firstAidWarnings.push("運送途中保持安靜涼爽通風、避免壓迫頸胸，出發前請先電聯確認急診室備有氧氣照護。");
  }

  // 4. High-risk patient profile modifiers
  const hasDiabetes = pet.chronicConditions.some((c) => c.includes("糖尿病"));
  const hasHypertension = pet.chronicConditions.some((c) => c.includes("高血壓"));

  if (hasDiabetes && /虛弱|搖晃|昏迷|抽搐|呆滯/.test(combinedText)) {
    hardRedFlag = true;
    score += 8;
    triggerReasons.push("慢性病史修飾因子：既有內分泌照護史合併神經或意識異常，屬優先急診警戒");
  }
  if (hasHypertension && (allCategories.includes("eye") || /失明|瞳孔異常|抽搐/.test(combinedText))) {
    hardRedFlag = true;
    score += 6;
    triggerReasons.push("慢性病史修飾因子：既有心血管／血壓照護史合併急性眼部或神經異常，須立即檢查");
  }
  if (pet.ageYears >= 10 || pet.ageYears < 1) {
    score += 2;
    triggerReasons.push(`高風險族群修飾：${pet.ageYears >= 10 ? "高齡" : "幼齡"}（縮短居家觀察容忍時限）`);
  }

  // 5. Conservative escalation on uncertain answers or custom "other" complaints
  const uncertainCount =
    Object.values(answers).filter((value) => /不確定|不明|未檢查/.test(asList(value).join(" "))).length +
    Object.values(vitals).filter((value) => /未查看|不確定/.test(asList(value).join(" "))).length;
  if (uncertainCount >= 2) {
    score = Math.max(score + 4, 4);
    triggerReasons.push(`安全護欄：共有 ${uncertainCount} 項關鍵資訊不確定，系統自動保守升級建議先電聯或就醫確認`);
  } else if (uncertainCount === 1) {
    score += 2;
    triggerReasons.push("安全護欄：部分關鍵資訊不確定，系統採保守評估原則");
  }
  if (allCategories.includes("other") || extraOtherLines.length > 0) {
    score = Math.max(score, 4);
    triggerReasons.push("其他補充主訴：含自訂未分類臨床觀察，建議至少電聯或門診由獸醫師確認");
  }

  // 6. Textbook ECC Checklist integration
  const ecc = evaluateTriage({
    species: pet.species,
    ageYears: pet.ageYears,
    yesIds: eccYesIds,
    toxinIds: eccToxinIds,
    temperatureC,
    restingRr: restingRR,
    labs: labValues,
  });
  for (const item of ecc.triggered) triggerReasons.push(`${item.id} ${item.ownerText}`);
  for (const tip of ecc.safetyTips) {
    if (!firstAidWarnings.includes(tip)) firstAidWarnings.push(tip);
  }
  if (ecc.level === "red") hardRedFlag = true;
  else if (ecc.level === "yellow") score = Math.max(score, 4);

  let level: TriageLevel = "green";
  if (hardRedFlag || score >= 8) level = "red";
  else if (score >= 4) level = "amber";

  const actionMap: Record<TriageLevel, { title: string; summary: string; reeval: string }> = {
    red: {
      title: "紅燈行動建議：請立即前往具 24H 急診條件之院所",
      summary:
        "依您勾選的可觀察現象與毛孩背景，已符合高危紅燈行動條件。請先電聯急診院所確認此刻可直接收治後立即出發，切勿等待觀察。",
      reeval: "立即出發（出發前先電聯確認可收治）",
    },
    amber: {
      title: "黃燈行動建議：請盡速預約今日門診或先電聯獸醫院諮詢",
      summary:
        "目前尚未命中立即危及生命之紅燈條件，但存在需獸醫師評估之異常或風險。建議今日內安排就診，或先致電原看診院所確認。",
      reeval: "未來 2–4 小時內密切觀察，惡化即改走紅燈",
    },
    green: {
      title: "綠燈行動建議：可先居家密切觀察並持續記錄",
      summary:
        "目前各項獨立生命徵象與主訴表現尚稱穩定，可先居家觀察並記錄變化。本結果絕非「保證沒事」，若出現下方任一警戒線請立即改走紅燈。",
      reeval: "每 4–6 小時重新檢視一次，超過 24 小時未改善請就診",
    },
  };

  const queryByCat: Record<TriageCategory, string> = {
    trauma: "small animal vehicular blunt trauma stabilization FAST ultrasound triage emergency",
    paralysis_gait:
      pet.species === "cat"
        ? "feline acute hindlimb paralysis aortic thromboembolism emergency"
        : "canine acute paraplegia intervertebral disc disease neurology emergency",
    seizure_neuro: "canine feline status epilepticus cluster seizures ACVIM consensus",
    respiratory: "canine feline acute respiratory distress dyspnea emergency",
    hematemesis_bleeding: "canine feline gastrointestinal hemorrhage hematemesis ulcer management",
    foreign_body: "canine feline gastrointestinal foreign body endoscopy surgery",
    toxin: "small animal toxicosis decontamination emergency management",
    urinary: "feline urethral obstruction emergency triage management",
    eye: "canine feline acute ocular emergency corneal ulcer glaucoma",
    gi_distress: "canine feline acute vomiting gastroenteritis gastric dilatation",
    reproductive: "canine feline dystocia pyometra emergency management",
    derm_allergy: "canine feline acute anaphylaxis angioedema urticaria emergency",
    other: "small animal emergency triage clinical assessment",
    general: "small animal emergency triage stabilization",
  };

  const vitalObservations = ATOMIC_VITAL_QUESTIONS.filter((vq) => asList(vitals[vq.key]).length > 0).map(
    (vq) => `${vq.label.replace(/（.*）/, "")}：${asList(vitals[vq.key]).join("、")}`
  );

  const matchedQIds = new Set(questions.map((q) => q.id));
  const unmappedOtherNotes = Object.entries(otherSectionNotes)
    .filter(([k, v]) => !matchedQIds.has(k) && v?.trim())
    .map(([, v]) => `其他補充觀察：${v.trim()}`);

  const DISPLAY_OBSERVATION_VALUE: Record<string, string> = {
    外觀無大出血但受撞擊需防內出血: "外觀無明顯出血，但受撞擊後喘氣／發抖",
    "近期有 NSAIDs／類固醇用藥史": "近期有消炎鎮痛或免疫調節類用藥史",
  };
  const specificObservations = [
    ...questions
      .filter((q) => asList(answers[q.id]).length > 0 || otherSectionNotes[q.id]?.trim())
      .map((q) => {
        const vals = [
          ...asList(answers[q.id]).map((v) => DISPLAY_OBSERVATION_VALUE[v] || v),
          otherSectionNotes[q.id]?.trim() ? `其他：${otherSectionNotes[q.id].trim()}` : "",
        ].filter(Boolean);
        return `${q.question.replace(/[？?]/g, "").replace(/（可複選）/, "")}：${vals.join("、")}`;
      }),
    ...unmappedOtherNotes,
  ];

  const durationList = asList(answers.duration);
  const fullComplaint = [
    symptomText.trim(),
    otherComplaintNote.trim() ? `【其他主訴補充】${otherComplaintNote.trim()}` : "",
  ]
    .filter(Boolean)
    .join("；");

  const now = new Date();
  const formattedTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  return {
    id: `ho-${Date.now()}`,
    petId: pet.id,
    createdAt: formattedTime,
    level,
    actionTitle: actionMap[level].title,
    actionSummary: actionMap[level].summary,
    chiefComplaintTimeline: `${fullComplaint || "未填寫文字描述（依勾選項目檢核）"}${
      durationList.length ? `（持續時間：${durationList.join("、")}）` : ""
    }`,
    otherComplaintNote: otherComplaintNote.trim() || undefined,
    keyObservations: [
      `臨床系統分類（支援複選）：${allCategories.map((c) => CATEGORY_LABELS[c]).join(" ＋ ")}`,
      ...(otherComplaintNote.trim() ? [`其他補充主訴：${otherComplaintNote.trim()}`] : []),
      ...(typeof temperatureC === "number" && !Number.isNaN(temperatureC)
        ? [`客觀量測體溫：${temperatureC} ℃`]
        : []),
      ...(typeof restingRR === "number" && !Number.isNaN(restingRR)
        ? [`休息呼吸次數：${restingRR} 次／分`]
        : []),
      ...specificObservations,
      ...vitalObservations,
      ...triggerReasons,
    ],
    multimodalNote: hasMedia ? mediaNote || "飼主已附加現場照片／短片（待診間檢視）" : undefined,
    authorizedHistory: {
      chronicConditions: pet.chronicConditions.length ? pet.chronicConditions : ["無已知慢性病史"],
      activeMedsSummary: activeMeds.length
        ? activeMeds.map(
            (m) =>
              `${m.name}${m.eyeSide ? ` (${m.eyeSide})` : ""}｜${m.frequencyText}${
                m.logs[0] ? `｜最近給藥 ${m.logs[0].takenAt}` : ""
              }`
          )
        : ["目前無登錄使用中處方藥"],
      allergies: pet.allergies.length ? pet.allergies : ["無已知藥物過敏"],
      recentChronicSnapshot,
    },
    escalationConditions: [
      "呼吸變得費力、貓咪出現張口呼吸，或牙齦轉為蒼白／發紫",
      "出現意識模糊、昏迷、抽搐、大量出血或劇烈疼痛哀嚎",
      "症狀在再評估時間窗內未見緩解或持續惡化",
    ],
    firstAidWarnings: firstAidWarnings.length ? firstAidWarnings : undefined,
    reevalWindow: actionMap[level].reeval,
    recommendedClinics: includeDemoClinics
      ? level === "red"
        ? TAOYUAN_DEMO_CLINICS.filter((c) => c.is24h)
        : TAOYUAN_DEMO_CLINICS
      : [],
    syncedToDiary: false,
    suggestedJournalQuery: queryByCat[category] || queryByCat.general,
  };
}
