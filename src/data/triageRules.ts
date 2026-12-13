/**
 * 頂急毛醫・飼主端檢傷規則（單一設定檔）
 *
 * 獸醫審規則時只改這個檔。
 * 「給飼主看的句子」不得寫病名、不得寫用藥或劑量。
 * reviewNote 只給改這個檔的人看，介面不會顯示。
 *
 * 來源整理自《急診判斷要點》2026-12-07 草稿（未經獸醫李妍慧審核）。
 * 出處縮寫：
 * - Norkus：Veterinary Technician's Manual for Small Animal Emergency and Critical Care, 2nd ed.
 * - Feline：Byers & Giunti, Feline Emergency & Critical Care Medicine, Edra 2021（頁碼為 PDF 頁）
 * - Ruys 2012：J Vet Emerg Crit Care 22(3):303–312
 * - Groesser 2025：J Vet Emerg Crit Care 35:637–646（VetTriS）
 * - Donnelly 2016：In Practice FOCUS Nov 2016
 */

export type Species = "dog" | "cat" | "rabbit" | "bird" | "guinea_pig" | "other_exotic";

export type AppliesTo = "all" | "dog_cat" | "dog" | "cat" | "rabbit" | "bird" | "guinea_pig" | "exotic";

export interface YesNoRule {
  kind: "yesno";
  id: string;
  band: "red" | "yellow";
  ownerText: string;
  appliesTo: AppliesTo;
  /** 幼犬幼貓才出現；年齡不明時也出現 */
  youngOnly?: boolean;
  citation: string;
  needsVetReview: boolean;
  reviewNote: string;
  /** 這些物種回答「有」時，黃燈改當紅燈 */
  yesIsRedForSpecies?: Species[];
  /** 這些題也回答「有」時，改當紅燈 */
  yesIsRedWith?: string[];
}

export interface NumericRule {
  kind: "numeric";
  id: string;
  band: "red" | "yellow";
  measure: "tempC" | "restingRr";
  /** 有填時：值 >= min 即命中（與 max 同時存在則為閉區間） */
  min?: number;
  max?: number;
  ownerText: string;
  citation: string;
  needsVetReview: boolean;
  reviewNote: string;
}

export interface ToxinItem {
  id: string;
  ownerText: string;
  citation: string;
  needsVetReview: boolean;
  reviewNote: string;
}

export interface OverlookedHint {
  id: string;
  ownerText: string;
  appliesTo: "all" | "dog" | "cat" | "dog_cat" | "rabbit" | "bird" | "exotic";
  citation: string;
}

export interface CriticalValue {
  code: string;
  name: string;
  unit: string;
  low?: number;
  high?: number;
  source: string;
  needsVetReview: boolean;
  /** 辨識用。比對時用大小寫不敏感、完整詞 */
  aliases: string[];
}

export interface SafetyTip {
  id: string;
  ownerText: string;
  /** toxin：只有誤食時加這句 */
  when: "red" | "toxin";
  citation: string;
  needsVetReview: boolean;
}

export const SPECIES_LABEL: Record<Species, string> = {
  dog: "狗",
  cat: "貓",
  rabbit: "兔子",
  bird: "鳥",
  guinea_pig: "天竺鼠",
  other_exotic: "其他小動物",
};

/** 介面上會顯示給團隊看的保守決定。不寫病名。 */
export const REVIEW_DECISIONS: { id: string; text: string }[] = [
  {
    id: "D01",
    text: "書上「馬上看」和「大約十五分鐘內」兩級，飼主端都當成紅燈。",
  },
  {
    id: "D02",
    text: "書上沒有「飼主可以在家等多久」。紅燈寫成現在出發；黃燈寫成今天就去，不寫可以等到明天；綠燈不給在家觀察的時數。",
  },
  {
    id: "D03",
    text: "貓的心跳兩本書不一致（160–220 與 120–200）。飼主端不收集心跳，因為在家不好量，也沒有選定哪一組。",
  },
  {
    id: "D04",
    text: "休息呼吸：超過每分鐘 40 次當紅燈（兩書上限都過了）；31–40 次當黃燈（落在兩書上限之間）。",
  },
  {
    id: "D05",
    text: "體溫：41 度以上或 36.7 度以下是紅燈；40.5–40.9 併入紅燈；40.0–40.4 是黃燈。",
  },
  {
    id: "D06",
    text: "二十四小時內抽第二次，當成紅燈（兩份文獻一個偏高、一個偏低，取較嚴）。",
  },
  {
    id: "D07",
    text: "「先壓 5–10 分鐘」的分鐘數不是書上的原句，沿用整理稿並標成待審。",
  },
  {
    id: "D08",
    text: "難產：犬沒有飼主端時限。犬貓都先用貓那組較短的時間（用力超過 30 分鐘、兩隻間隔超過 4 小時）。",
  },
  {
    id: "D09",
    text: "貓一直吐，回答有就升紅燈。犬維持黃燈。",
  },
  {
    id: "D10",
    text: "尖銳物或線直接紅燈。一般吞下的東西是黃燈；若同時一直吐，改紅燈。",
  },
  {
    id: "D11",
    text: "幼犬幼貓超過 6 小時沒吃，用較新、較嚴的 6 小時，不用 12 小時。",
  },
  {
    id: "D12",
    text: "被蛇或蟲咬時，飼主分不出毒性，一律紅燈。台灣毒蛇、蟾蜍、殺蟲劑這批書沒有台灣清單，仍先列紅燈。",
  },
  {
    id: "D13",
    text: "兔子不吃或不排便：不採「先等半天」。一回答有就是紅燈。",
  },
  {
    id: "D14",
    text: "紅燈出發提示（有蓋運輸籠、呼吸吃力不要強壓、不要拔出插入物）是這次產品要求，整理稿原本未收，需要獸醫與法規再看。",
  },
  {
    id: "D15",
    text: "肚子突然鼓硬這一題只出現在狗的清單。書上說貓很少見，而且沒有足夠資料。",
  },
  {
    id: "D16",
    text: "檢驗危急值除了血糖很低有書上依據，其餘門檻都是候選，全部待審，不拿來解釋原因。",
  },
];

export const RED_RULES: YesNoRule[] = [
  {
    kind: "yesno",
    id: "R01",
    band: "red",
    ownerText: "呼吸明顯很吃力：張口喘、肚子大幅起伏、脖子伸長、手肘外張、不肯躺，或牙齦發紫、發白",
    appliesTo: "all",
    citation: "Ruys A1 p.309、A2 p.311；Groesser T3 p.640、T4 p.641；Donnelly p.9；Feline 第1章 PDF 51、PDF 177",
    needsVetReview: true,
    reviewNote: "貓張口可能只是壓力或疼痛，飼主無法分辨，一律從嚴。中度呼吸窘迫在書上是橘燈，已併入紅燈。",
  },
  {
    kind: "yesno",
    id: "R02",
    band: "red",
    ownerText: "叫不醒、對呼喚沒反應，或突然倒下、癱軟、站不起來",
    appliesTo: "all",
    citation: "Ruys A1 p.309；Groesser T3 p.640、T4 p.641；Norkus p.6；Feline 第1章 PDF 54",
    needsVetReview: true,
    reviewNote: "無反應為紅；意識改變在書上為橘，已併入紅燈。",
  },
  {
    kind: "yesno",
    id: "R03",
    band: "red",
    ownerText: "正在抽搐，或抽超過 5 分鐘、短時間連續抽、抽完一直醒不過來，或 24 小時內已經是第二次",
    appliesTo: "all",
    citation: "Ruys A1 p.309；Groesser T3 p.640；Norkus p.230；Feline PDF 814",
    needsVetReview: true,
    reviewNote: "24 小時內第二次：Ruys 為橘、Groesser 為黃（>2 次）。保守把第二次就當紅燈。",
  },
  {
    kind: "yesno",
    id: "R04",
    band: "red",
    ownerText: "一直蹲砂盆或做排尿的樣子，卻尿不出來或只滴幾滴，尤其是公貓",
    appliesTo: "dog_cat",
    citation: "Feline 第1章 PDF 50、54，PDF 755；Norkus p.164；Ruys p.305–306、A1 p.309",
    needsVetReview: false,
    reviewNote: "不要問「有沒有尿」，要問「尿得出來嗎」。書上此項曾被漏掉。",
  },
  {
    kind: "yesno",
    id: "R05",
    band: "red",
    ownerText: "肚子突然鼓起來變硬，一直想吐卻吐不出來，流口水或坐立不安（大型、胸深的狗特別要注意）",
    appliesTo: "dog",
    citation: "Ruys A1 p.309；Groesser T3 p.640；Norkus p.138",
    needsVetReview: true,
    reviewNote: "對應大型犬腹脹情境。書上寫貓極少、貓的資料查無，所以題目只給狗。",
  },
  {
    kind: "yesno",
    id: "R06",
    band: "red",
    ownerText: "有流血，壓住 5–10 分鐘仍止不住，或血一直滲出來",
    appliesTo: "all",
    citation: "Ruys A2 p.311；Groesser T3 p.640、T4 p.641",
    needsVetReview: true,
    reviewNote: "分鐘數是整理稿補的，書上只說持續直接加壓，沒有給分鐘。",
  },
  {
    kind: "yesno",
    id: "R07",
    band: "red",
    ownerText: "牙齦或嘴唇是白的、灰的或藍紫的；或按壓牙齦放開後，超過 2 秒顏色才回來",
    appliesTo: "all",
    citation: "Norkus p.6–7；Donnelly p.9；Ruys A1 p.309；Groesser T4 p.641",
    needsVetReview: true,
    reviewNote: "深色牙齦不好看，可看舌下或眼瞼內側。蒼白未休克在書上為橘，已併入紅燈。",
  },
  {
    kind: "yesno",
    id: "R08",
    band: "red",
    ownerText: "剛發生車禍、從高處掉下、被大動物咬，或被重的東西壓到，就算看起來還好",
    appliesTo: "all",
    citation: "Norkus p.4；Feline 第1章 PDF 54、PDF 279；Ruys A1 p.309；Groesser T3 p.640",
    needsVetReview: false,
    reviewNote: "傷口露出內臟或胸腹有穿刺也歸這題。",
  },
  {
    kind: "yesno",
    id: "R09",
    band: "red",
    ownerText: "可能吃到或舔到不該吃的東西，或不確定有沒有吃到",
    appliesTo: "all",
    citation: "Norkus p.295；Feline 第1章 PDF 54；Ruys A1 p.309；Groesser T4 p.641",
    needsVetReview: true,
    reviewNote: "書上多為橘燈。有疑慮就當有害。不讓飼主自己換算巧克力劑量。",
  },
  {
    kind: "yesno",
    id: "R10",
    band: "red",
    ownerText: "曬到太陽或關在悶熱的車、房間後，喘個不停、虛弱、站不穩或意識不清楚",
    appliesTo: "all",
    citation: "Ruys A1 p.309；Groesser T3 p.640；Norkus p.265；Feline PDF 666",
    needsVetReview: false,
    reviewNote: "短頭犬風險較高。體溫數字另見數值規則。",
  },
  {
    kind: "yesno",
    id: "R11",
    band: "red",
    ownerText: "被蛇、蜂或其他毒蟲咬到或螫到",
    appliesTo: "all",
    citation: "Feline 第1章 PDF 50；Ruys A1 p.309；Groesser T4 p.641；Norkus p.266–267",
    needsVetReview: true,
    reviewNote: "查無台灣毒蛇毒蟲專書。中等毒性在書上為黃，飼主無法分辨，一律紅。",
  },
  {
    kind: "yesno",
    id: "R12",
    band: "red",
    ownerText: "正在生，但用力超過 30 分鐘還沒生出來、看到寶寶卡在產道、兩隻之間超過 4 小時、流出綠色或大量血，或媽媽很沒精神",
    appliesTo: "dog_cat",
    citation: "Norkus p.275–276；Feline PDF 795、798；Ruys A1 p.309",
    needsVetReview: true,
    reviewNote: "時限數字來自貓。犬的飼主端時限查無，保守套用。見 D08。",
  },
  {
    kind: "yesno",
    id: "R13",
    band: "red",
    ownerText: "眼球掉出來或凸出，眼睛被刺到，或被化學品噴到",
    appliesTo: "all",
    citation: "Ruys A1 p.309；Groesser T4 p.641；Norkus p.5；Feline PDF 839",
    needsVetReview: true,
    reviewNote: "書上為橘燈，已併入紅燈。",
  },
  {
    kind: "yesno",
    id: "R14",
    band: "red",
    ownerText: "痛到尖叫、不讓人碰、不能站，或一碰就叫而且喘",
    appliesTo: "all",
    citation: "Groesser T4 p.641；Ruys A1 p.310、A2 p.311",
    needsVetReview: true,
    reviewNote: "嚴重疼痛在書上為橘燈，已併入紅燈。",
  },
  {
    kind: "yesno",
    id: "R15",
    band: "red",
    ownerText: "貓的後腳突然拖著走、站不起來，同時大叫或喘；或腳掌、後腿摸起來冰、顏色變淡",
    appliesTo: "cat",
    citation: "Feline PDF 259；Feline 第1章 PDF 54；Ruys A1 p.309",
    needsVetReview: false,
    reviewNote: "不要在飼主端寫病名。",
  },
  {
    kind: "yesno",
    id: "R16",
    band: "red",
    ownerText: "突然看不見、會去撞東西，或行為跟平常完全不一樣（躲起來、大叫、攻擊、好像迷路）",
    appliesTo: "all",
    citation: "Groesser T4 p.641；Ruys A1 p.309、A2 p.310–311",
    needsVetReview: true,
    reviewNote: "書上為橘燈，定義是 24 小時內的負面改變，已併入紅燈。",
  },
  {
    kind: "yesno",
    id: "R17",
    band: "red",
    ownerText: "吐出來的東西有糞便的味道，或貓一直吐、吃的喝的都吐出來",
    appliesTo: "dog_cat",
    citation: "Groesser T4 p.641；Feline 第1章 PDF 54",
    needsVetReview: false,
    reviewNote: "犬的持續嘔吐見 Y01，不在這一題自動升紅。",
  },
  {
    kind: "yesno",
    id: "R18",
    band: "red",
    ownerText: "軟趴趴、目光呆呆的、走路搖晃（幼犬、幼貓、小型狗，或正在施打胰島素的動物要特別注意）",
    appliesTo: "all",
    citation: "Ruys A1 p.309、A2 p.310；Groesser T3 p.640；Norkus p.185；Feline PDF 874",
    needsVetReview: false,
    reviewNote: "血糖數字飼主端不測。書上的糖水等處置不收。",
  },
  {
    kind: "yesno",
    id: "Y06X",
    band: "red",
    ownerText: "幼犬又吐又拉，而且有血，或明顯越來越沒精神",
    appliesTo: "dog_cat",
    youngOnly: true,
    citation: "Hot Topics（Mazzaferro）p.408",
    needsVetReview: true,
    reviewNote: "Y06 本體維持黃燈。有血或惡化保守升紅。飼主端不寫病名。書上說只靠症狀判斷準確度有限。",
  },
];

export const YELLOW_RULES: YesNoRule[] = [
  {
    kind: "yesno",
    id: "Y01",
    band: "yellow",
    ownerText: "一直吐：一小時內吐好幾次，或超過一天還在吐",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310；Feline 第1章 PDF 54",
    needsVetReview: true,
    reviewNote: "貓的頑固嘔吐，Feline 列為需立即就醫，所以貓回答有就升紅。",
    yesIsRedForSpecies: ["cat"],
  },
  {
    kind: "yesno",
    id: "Y02",
    band: "yellow",
    ownerText: "大便變黑、像柏油一樣",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "yesno",
    id: "Y03",
    band: "yellow",
    ownerText: "吞了不能消化的東西，例如骨頭、塑膠、襪子，或不確定有沒有吞",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.309–310；Norkus p.136",
    needsVetReview: true,
    reviewNote: "尖銳物另見 Y03S。若同時 Y01，升紅。",
    yesIsRedWith: ["Y01"],
  },
  {
    kind: "yesno",
    id: "Y03S",
    band: "red",
    ownerText: "吞了針、魚鉤、線，或其他尖銳的東西",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.309–310；Norkus p.136",
    needsVetReview: true,
    reviewNote: "整理稿建議尖銳物或線狀物直接紅燈，待獸醫確認。放在紅燈清單。",
  },
  {
    kind: "yesno",
    id: "Y04",
    band: "yellow",
    ownerText: "尿的顏色變紅，但沒有一直用力、也沒有頻頻想尿",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310",
    needsVetReview: false,
    reviewNote: "若同時尿不出來，應走 R04，紅燈優先。",
  },
  {
    kind: "yesno",
    id: "Y05",
    band: "yellow",
    ownerText: "未滿 12 週的幼犬或幼貓，已經超過 6 小時沒吃",
    appliesTo: "dog_cat",
    youngOnly: true,
    citation: "Groesser T5 p.642（≥6 小時）；Ruys A2 p.310（≥12 小時）",
    needsVetReview: true,
    reviewNote: "兩篇門檻不同，採用較新較嚴的 6 小時。",
  },
  {
    kind: "yesno",
    id: "Y06",
    band: "yellow",
    ownerText: "幼犬還沒完成預防接種，又吐又拉、沒精神或不吃",
    appliesTo: "dog_cat",
    youngOnly: true,
    citation: "Hot Topics（Mazzaferro）p.408",
    needsVetReview: true,
    reviewNote: "有血或明顯惡化走 Y06X。不寫病名。",
  },
  {
    kind: "yesno",
    id: "Y07",
    band: "yellow",
    ownerText: "剛剛抽過一次，現在已經停了，看起來恢復平常",
    appliesTo: "dog_cat",
    citation: "Ruys A1 p.310；Norkus p.230",
    needsVetReview: true,
    reviewNote: "書上院內單次抽搐偏綠。飼主端仍請今天看，因為書上沒有在家觀察時限。24 小時內再抽走 R03。",
  },
  {
    kind: "yesno",
    id: "Y08",
    band: "yellow",
    ownerText: "這 24 小時內新出現走路搖晃、後腳沒力、歪頭，或眼睛一直轉",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310",
    needsVetReview: false,
    reviewNote: "若已經站不起來，走 R02。",
  },
  {
    kind: "yesno",
    id: "Y09",
    band: "yellow",
    ownerText: "看得出在痛：不愛動、碰了會低吼、跛著不肯著地、不想玩或不想吃",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "yesno",
    id: "Y10",
    band: "yellow",
    ownerText: "臉、眼睛周圍或嘴唇突然腫起來",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310",
    needsVetReview: false,
    reviewNote: "若呼吸變吃力，飼主應同時點 R01，紅燈優先。",
  },
  {
    kind: "yesno",
    id: "Y11",
    band: "yellow",
    ownerText: "傷口很大、很深，或被其他動物咬傷",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A1 p.310；Feline PDF 364",
    needsVetReview: false,
    reviewNote: "高處墜落或車禍走 R08，不在這題。",
  },
  {
    kind: "yesno",
    id: "Y12",
    band: "yellow",
    ownerText: "嘴巴很乾、眼睛凹下去，或捏起皮膚後很慢才平回去",
    appliesTo: "dog_cat",
    citation: "Groesser T5 p.642；Ruys A2 p.310",
    needsVetReview: true,
    reviewNote: "Groesser 指出這類判斷準確度有限，只當輔助題。",
  },
  {
    kind: "yesno",
    id: "Y14",
    band: "yellow",
    ownerText: "癢到一直抓、一直咬，而且抓到流血",
    appliesTo: "dog_cat",
    citation: "Ruys A1 p.310；Groesser T5 p.642",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "yesno",
    id: "Y15",
    band: "yellow",
    ownerText: "懷孕中，陰道有出血",
    appliesTo: "dog_cat",
    citation: "Ruys A1 p.310",
    needsVetReview: false,
    reviewNote: "量大或很虛弱時，應同時點 R06 或 R02。",
  },
  {
    kind: "yesno",
    id: "Y16",
    band: "yellow",
    ownerText: "貓幾乎超過 2 天沒吃東西",
    appliesTo: "cat",
    citation: "Feline PDF 955",
    needsVetReview: true,
    reviewNote: "書上是「最短約 2 天」，不是統一標準。不寫病名。",
  },
  {
    kind: "yesno",
    id: "Y17",
    band: "yellow",
    ownerText: "眼睛瞇著、一直流淚、怕光，或外觀突然不一樣",
    appliesTo: "dog_cat",
    citation: "Feline PDF 838",
    needsVetReview: false,
    reviewNote: "眼球脫出或突然看不見走 R13、R16。",
  },
  {
    kind: "yesno",
    id: "Y18",
    band: "yellow",
    ownerText: "精神、食慾或排便跟平常明顯不一樣，而且一直持續",
    appliesTo: "dog_cat",
    citation: "Feline 第1章 PDF 54；Wong 2025 摘要",
    needsVetReview: true,
    reviewNote: "兜底題。研究指出自動判斷容易把輕的也抬高，所以這題只到黃燈。",
  },
];

export const EXOTIC_RULES: YesNoRule[] = [
  {
    kind: "yesno",
    id: "E01",
    band: "red",
    ownerText: "鳥看起來毛蓬蓬的、待在籠底，或呼吸很吃力",
    appliesTo: "bird",
    citation: "Norkus p.375、p.378",
    needsVetReview: true,
    reviewNote: "書上說病鳥一律當急診，運送壓力本身可能致命。少碰是否寫進提示，待審。",
  },
  {
    kind: "yesno",
    id: "E02",
    band: "red",
    ownerText: "母鳥在下蛋，卻待在籠底、一直用力、肚子脹或呼吸吃力",
    appliesTo: "bird",
    citation: "Norkus p.378",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "yesno",
    id: "E03",
    band: "red",
    ownerText: "兔子不吃、沒有大便或糞球變很小、肚子脹或痛、很沒精神",
    appliesTo: "rabbit",
    citation: "Norkus p.365",
    needsVetReview: true,
    reviewNote: "整理稿寫的「半天」書上查無。保守：一回答有就紅燈，不等半天。",
  },
  {
    kind: "yesno",
    id: "E04",
    band: "red",
    ownerText: "家裡大約超過 29 度，兔子喘、流口水、虛弱或抽搐",
    appliesTo: "rabbit",
    citation: "Norkus p.365",
    needsVetReview: false,
    reviewNote: "書上為超過 85°F。",
  },
  {
    kind: "yesno",
    id: "E05",
    band: "yellow",
    ownerText: "兔子的尿看起來紅紅的，但精神、食慾都還好",
    appliesTo: "rabbit",
    citation: "Norkus p.366",
    needsVetReview: true,
    reviewNote: "兔尿本來就可能偏黃、褐、紅。若同時不吃或肚子脹，飼主應點 E03。",
  },
  {
    kind: "yesno",
    id: "E06",
    band: "red",
    ownerText: "天竺鼠排尿很用力、一直想尿、會叫，或尿裡有血",
    appliesTo: "guinea_pig",
    citation: "Norkus p.368",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "yesno",
    id: "E07",
    band: "yellow",
    ownerText: "天竺鼠不吃、拉肚子或肚子脹",
    appliesTo: "guinea_pig",
    citation: "Norkus p.368",
    needsVetReview: true,
    reviewNote: "書上寫惡化要升級。若同時很沒精神或站不穩，飼主應點 R02，紅燈優先。",
  },
  {
    kind: "yesno",
    id: "E00",
    band: "red",
    ownerText: "其他小動物很沒精神、不吃、呼吸吃力或站不穩",
    appliesTo: "exotic",
    citation: "Norkus p.361 起。雪貂、爬蟲等段落這次沒有逐條抽出",
    needsVetReview: true,
    reviewNote: "只在「其他小動物」顯示，避免鳥兔重複。其餘物種待補。",
  },
];

export const NUMERIC_RULES: NumericRule[] = [
  {
    kind: "numeric",
    id: "T-HIGH",
    band: "red",
    measure: "tempC",
    min: 41,
    ownerText: "量到的體溫是 41°C 以上",
    citation: "Ruys A1 p.309–310；Groesser T3 p.640；Feline PDF 666",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "numeric",
    id: "T-LOW",
    band: "red",
    measure: "tempC",
    max: 36.7,
    ownerText: "量到的體溫是 36.7°C 或更低",
    citation: "Ruys A1 p.309–310；Groesser T3 p.640",
    needsVetReview: false,
    reviewNote: "",
  },
  {
    kind: "numeric",
    id: "T-ORANGE",
    band: "red",
    measure: "tempC",
    min: 40.5,
    max: 40.9,
    ownerText: "量到的體溫是 40.5–40.9°C（這一段在書上較急，飼主端先當紅燈）",
    citation: "Ruys A1 p.309–310；Groesser T3–T4 p.640–641",
    needsVetReview: true,
    reviewNote: "書上這段是橘燈，依保守決定併入紅燈。",
  },
  {
    kind: "numeric",
    id: "Y13",
    band: "yellow",
    measure: "tempC",
    min: 40.0,
    max: 40.4,
    ownerText: "量到的體溫是 40.0–40.4°C",
    citation: "Ruys A1 p.310；Groesser T5 p.642",
    needsVetReview: true,
    reviewNote: "Y13。書上是院內黃燈，不是飼主可等待的時數。",
  },
  {
    kind: "numeric",
    id: "RR-RED",
    band: "red",
    measure: "restingRr",
    min: 41,
    ownerText: "休息時呼吸超過每分鐘 40 次",
    citation: "Norkus p.6（20–40）；Donnelly p.9（15–30）",
    needsVetReview: true,
    reviewNote: "兩書上限不一致。超過 40 兩書都已超出，當紅燈。",
  },
  {
    kind: "numeric",
    id: "RR-YEL",
    band: "yellow",
    measure: "restingRr",
    min: 31,
    max: 40,
    ownerText: "休息時呼吸是每分鐘 31–40 次",
    citation: "Norkus p.6；Donnelly p.9",
    needsVetReview: true,
    reviewNote: "落在兩書上限之間，先當黃燈，不收集心跳。",
  },
];

export const TOXINS: ToxinItem[] = [
  {
    id: "TX-LILY",
    ownerText: "百合（含花、葉、花粉，尤其是貓）",
    citation: "Feline PDF 579；Norkus p.306；R09",
    needsVetReview: false,
    reviewNote: "腸胃情形緩和後仍可能變嚴重。不寫病名，只請立刻出發並帶包裝。",
  },
  {
    id: "TX-XYL",
    ownerText: "無糖口香糖或含木糖醇的食物",
    citation: "Norkus p.311；R09",
    needsVetReview: false,
    reviewNote: "不提供劑量換算。",
  },
  {
    id: "TX-CHOC",
    ownerText: "巧克力",
    citation: "Norkus p.303；R09",
    needsVetReview: true,
    reviewNote: "毒性與種類、吃的量、體重有關。飼主端不換算，吃到就先當紅燈。",
  },
  {
    id: "TX-GRAPE",
    ownerText: "葡萄或葡萄乾",
    citation: "R09 清單；Norkus p.295 時間很重要",
    needsVetReview: true,
    reviewNote: "整理稿列入 R09。這批書沒有另頁細項，待審。",
  },
  {
    id: "TX-ACET",
    ownerText: "人用止痛或退燒藥（例如普拿疼、布洛芬這一類）",
    citation: "Norkus p.300；R09",
    needsVetReview: true,
    reviewNote: "只點名常見種類讓飼主認得包裝，不寫劑量、不建議使用。",
  },
  {
    id: "TX-ROD",
    ownerText: "老鼠藥",
    citation: "Norkus p.301；R09",
    needsVetReview: false,
    reviewNote: "症狀可能幾天後才出現，所以不能等症狀。",
  },
  {
    id: "TX-INSECT",
    ownerText: "殺蟲劑、農藥",
    citation: "查無台灣清單。R09「不確定也算」；Norkus p.295",
    needsVetReview: true,
    reviewNote: "整理稿寫查無台灣常見毒物清單。保守列入。",
  },
  {
    id: "TX-TOAD",
    ownerText: "蟾蜍（舔到或咬到）",
    citation: "查無本文件出處。保守列入，待審",
    needsVetReview: true,
    reviewNote: "台灣飼主常見，這批書沒有專頁。",
  },
  {
    id: "TX-SNAKE",
    ownerText: "台灣常見毒蛇（龜殼花、百步蛇、雨傘節、眼鏡蛇）",
    citation: "查無台灣毒蛇專書。Norkus p.266–267 為美洲蛇種；Feline 第1章 PDF 50",
    needsVetReview: true,
    reviewNote: "俗名供飼主辨認，不描述處置。一律紅燈。",
  },
  {
    id: "TX-ANTI",
    ownerText: "防凍液，或其他不確定的化學品",
    citation: "R09；Norkus p.295",
    needsVetReview: true,
    reviewNote: "整理稿 R09 有列防凍液。",
  },
  {
    id: "TX-HUMAN",
    ownerText: "其他人類藥品",
    citation: "Norkus p.295；R09",
    needsVetReview: false,
    reviewNote: "帶包裝，不自行換算。",
  },
];

export const OVERLOOKED: OverlookedHint[] = [
  {
    id: "H01",
    ownerText: "貓一直在砂盆用力，常常被當成便秘。請看的是尿得出來嗎，不是有沒有蹲。",
    appliesTo: "cat",
    citation: "Norkus p.164；Feline PDF 755",
  },
  {
    id: "H02",
    ownerText: "大型狗乾嘔、肚子鼓、坐不住、流口水，即使症狀看起來模糊，也先當緊急。",
    appliesTo: "dog",
    citation: "Norkus p.138",
  },
  {
    id: "H03",
    ownerText: "很費力的呼吸，容易被看成普通的喘氣，或以為牠只是在聞。",
    appliesTo: "all",
    citation: "Norkus p.9",
  },
  {
    id: "H04",
    ownerText: "貓安靜坐著、呼吸只是稍快，也可能已經很吃力。不要為了看清楚而強抱。",
    appliesTo: "cat",
    citation: "Donnelly p.9；Feline 第1章 PDF 56",
  },
  {
    id: "H05",
    ownerText: "車禍或摔落之後看起來沒事，仍可能過一陣子才變嚴重。",
    appliesTo: "all",
    citation: "Norkus p.4；Feline PDF 279",
  },
  {
    id: "H06",
    ownerText: "貓碰到百合後即使好像舒服一點，還是要立刻給獸醫看，不要等。",
    appliesTo: "cat",
    citation: "Feline PDF 579；Norkus p.306",
  },
  {
    id: "H07",
    ownerText: "吃到老鼠藥，有時要過幾天才看出不對勁，所以不能等出現變化才出發。",
    appliesTo: "all",
    citation: "Norkus p.301",
  },
  {
    id: "H08",
    ownerText: "含木糖醇的東西，不要等看起來恢復了再決定去不去。",
    appliesTo: "all",
    citation: "Norkus p.311",
  },
  {
    id: "H09",
    ownerText: "貓常常把不舒服藏到比較晚，看起來只是有一點不一樣，就值得今天讓獸醫看。",
    appliesTo: "cat",
    citation: "Feline 第1章 PDF 54",
  },
  {
    id: "H10",
    ownerText: "正在生的時候，不確定該不該再等，就先用紅燈那一題核對，不要一直等。",
    appliesTo: "dog_cat",
    citation: "Norkus p.275–276；Feline PDF 795",
  },
  {
    id: "H11",
    ownerText: "幼犬幼貓的精神和不吃，不能用成犬成貓的標準硬撐。",
    appliesTo: "all",
    citation: "Feline PDF 802",
  },
];

export const SAFETY_TIPS: SafetyTip[] = [
  {
    id: "S1",
    when: "red",
    ownerText: "放進有蓋的運輸籠或航空箱，蓋好再走。",
    citation: "產品要求的到院前安全提示；待獸醫審",
    needsVetReview: true,
  },
  {
    id: "S2",
    when: "red",
    ownerText: "呼吸很吃力時，不要壓住牠，也不要強抱。",
    citation: "Feline 第1章 PDF 56",
    needsVetReview: true,
  },
  {
    id: "S3",
    when: "red",
    ownerText: "身上若有插著的東西，不要自己拔出來。",
    citation: "Feline 第1章 PDF 54",
    needsVetReview: true,
  },
  {
    id: "S4",
    when: "toxin",
    ownerText: "把包裝、剩下的東西一起帶去。不要自己催吐。",
    citation: "Norkus p.295",
    needsVetReview: true,
  },
];

/**
 * 危急值：命中就讓燈號至少變成紅燈，飼主只看到「有檢驗值需要獸醫立即確認」和數字。
 * 除血糖低值有書上依據外，其餘都是候選門檻，needsVetReview 必須維持 true，直到獸醫改數字。
 * 單位依 IDEXX Catalyst／ProCyte 常見報告：濃度用 mg/dL 或 mmol/L，血球用 K/µL、%。
 */
export const CRITICAL_VALUES: CriticalValue[] = [
  {
    code: "GLU",
    name: "血糖",
    unit: "mg/dL",
    low: 60,
    high: 500,
    source: "低值 ≤60 mg/dL（約 3.3 mmol/L）：Ruys A2 p.310；Feline PDF 874。高值 ≥500：候選，原文未列，待審。",
    needsVetReview: true,
    aliases: ["GLU", "GLUCOSE", "血糖"],
  },
  {
    code: "BUN",
    name: "尿素氮",
    unit: "mg/dL",
    high: 130,
    source: "候選危急值，原文未列門檻，待審。只標數字，不解釋原因。",
    needsVetReview: true,
    aliases: ["BUN", "UREA", "尿素氮"],
  },
  {
    code: "CREA",
    name: "肌酸酐",
    unit: "mg/dL",
    high: 8,
    source: "候選危急值，原文未列門檻，待審。門檻故意設高，避免一般偏高就被當成危急。",
    needsVetReview: true,
    aliases: ["CREA", "CREAT", "CREATININE", "肌酸酐"],
  },
  {
    code: "NA",
    name: "鈉",
    unit: "mmol/L",
    low: 125,
    high: 170,
    source: "候選危急值，待審。",
    needsVetReview: true,
    aliases: ["NA", "SODIUM", "鈉"],
  },
  {
    code: "K",
    name: "鉀",
    unit: "mmol/L",
    low: 2.5,
    high: 6.5,
    source: "候選危急值，待審。",
    needsVetReview: true,
    aliases: ["K", "POTASSIUM", "鉀"],
  },
  {
    code: "CL",
    name: "氯",
    unit: "mmol/L",
    low: 90,
    high: 125,
    source: "候選危急值，待審。",
    needsVetReview: true,
    aliases: ["CL", "CHLORIDE", "氯"],
  },
  {
    code: "CA",
    name: "鈣",
    unit: "mg/dL",
    low: 6,
    high: 14,
    source: "候選危急值（總鈣，mg/dL），待審。離子鈣不要用這組數字。",
    needsVetReview: true,
    aliases: ["CA", "CALCIUM", "鈣"],
  },
  {
    code: "HCT",
    name: "血容比",
    unit: "%",
    low: 15,
    high: 70,
    source: "候選危急值，待審。",
    needsVetReview: true,
    aliases: ["HCT", "PCV", "血容比", "紅血球壓積"],
  },
  {
    code: "HGB",
    name: "血紅素",
    unit: "g/dL",
    low: 5,
    source: "候選危急值，待審。",
    needsVetReview: true,
    aliases: ["HGB", "HGB", "HB", "血紅素"],
  },
  {
    code: "WBC",
    name: "白血球",
    unit: "K/µL",
    low: 1,
    high: 50,
    source: "候選危急值，待審。",
    needsVetReview: true,
    aliases: ["WBC", "白血球"],
  },
  {
    code: "PLT",
    name: "血小板",
    unit: "K/µL",
    low: 25,
    source: "候選危急值，待審。ProCyte 常見單位是 K/µL。",
    needsVetReview: true,
    aliases: ["PLT", "PLATELET", "血小板"],
  },
  {
    code: "KET",
    name: "尿酮",
    unit: "mg/dL",
    high: 80,
    source: "候選：報告寫 large、3+ 或 ≥80 mg/dL 時先請獸醫立刻看。待審。不解釋原因。",
    needsVetReview: true,
    aliases: ["KET", "KETONE", "KETONES", "尿酮", "酮體"],
  },
];

export const ACTION_COPY = {
  red: {
    title: "紅燈・現在就出發",
    body: "你點到的狀況，需要獸醫現在看。先打電話問醫院收不收，再出發。不要在家等。這不是診斷。",
  },
  yellow: {
    title: "黃燈・今天就讓獸醫看",
    body: "還沒有點到要立刻衝急診的項目，但今天內要讓獸醫看，不要拖到明天。若又出現紅燈清單裡的狀況，就改成現在出發。這不是診斷。",
  },
  green: {
    title: "綠燈・先在家看著",
    body: "目前沒有點到需要今天就醫的項目。這不是保證沒問題。情況一變，就再看一次清單。書上沒有「可以在家觀察幾小時」，所以這裡不給等待時間。",
  },
} as const;

export function isExoticSpecies(species: Species): boolean {
  return species === "rabbit" || species === "bird" || species === "guinea_pig" || species === "other_exotic";
}

export function ruleApplies(appliesTo: AppliesTo, species: Species): boolean {
  if (appliesTo === "all") return true;
  if (appliesTo === "dog_cat") return species === "dog" || species === "cat";
  if (appliesTo === "exotic") return species === "other_exotic";
  return appliesTo === species;
}

export function visibleYesNoRules(species: Species, ageYears: number | null): YesNoRule[] {
  const all = [...RED_RULES, ...YELLOW_RULES, ...EXOTIC_RULES];
  return all.filter((rule) => {
    if (!ruleApplies(rule.appliesTo, species)) return false;
    if (rule.youngOnly && ageYears !== null && ageYears >= 1) return false;
    if (rule.id === "E00" && species !== "other_exotic") return false;
    return true;
  });
}
