import { CareTracker } from "@/types/pet";

export type TrackerTemplate = Omit<CareTracker, "id" | "petId" | "createdAt"> & {
  templateId: string;
};

/**
 * Optional modular starter templates for Care Trackers.
 * Users can pick any template and freely add/remove metrics, rename, change units,
 * switch treatment modality, or start from a 100% blank custom tracker.
 */
export const TRACKER_TEMPLATES: TrackerTemplate[] = [
  {
    templateId: "tpl-blank",
    title: "空白自訂追蹤計畫",
    categoryTag: "完全自訂",
    description: "從零開始自由定義追蹤項目名稱、數值指標、單位、處置或外觀照片。",
    modules: { metrics: true, events: false, treatment: false, photos: true },
    metricDefs: [{ key: "m1", label: "主要追蹤數值", unit: "cm" }],
    redFlagChecklist: [],
  },
  {
    templateId: "tpl-mass",
    title: "腫瘤／團塊與體重追蹤",
    categoryTag: "腫瘤／外科",
    description: "記錄團塊長寬公分數、體重變化與外觀照片比對（可自行增減部位指標）。",
    modules: { metrics: true, events: true, treatment: false, photos: true },
    metricDefs: [
      { key: "mass_len", label: "團塊長度", unit: "cm" },
      { key: "mass_wid", label: "團塊寬度", unit: "cm" },
      { key: "weight", label: "體重", unit: "kg" },
    ],
    redFlagChecklist: [
      "團塊表面破裂滲血或明顯化膿",
      "短時間內快速腫大壓迫呼吸或吞嚥",
      "持續拒食、反覆嘔吐或明顯虛弱",
    ],
  },
  {
    templateId: "tpl-ckd",
    title: "慢性腎病（CKD）居家照護",
    categoryTag: "內科／泌尿",
    description: "追蹤體重、飲水量與皮下輸液量（含施打部位輪替與防重複記錄）。",
    modules: { metrics: true, events: false, treatment: true, photos: false },
    metricDefs: [
      { key: "weight", label: "體重", unit: "kg" },
      { key: "water", label: "單日飲水量", unit: "mL" },
    ],
    treatmentDef: {
      label: "皮下輸液執行",
      defaultSubstance: "依院所處方等張輸液",
      defaultDose: "依醫囑（如 100 mL）",
      syringeSpec: "皮下輸液套",
      slots: ["晚間輸液"],
      sites: ["左肩胛", "右肩胛", "左側腹", "右側腹"],
      askFedBefore: false,
      preventDuplicate: true,
    },
    redFlagChecklist: [
      "超過 24 小時完全拒食或持續嘔吐",
      "明顯虛弱、口腔異味惡化或尿量驟減／無尿",
      "皮下輸液後出現呼吸急促或胸腹起伏變大",
    ],
  },
  {
    templateId: "tpl-cardio",
    title: "心臟病休息呼吸次數（SRR）",
    categoryTag: "心臟內科",
    description: "記錄熟睡時每分鐘呼吸次數（SRR）、體重與咳嗽／昏厥事件日誌。",
    modules: { metrics: true, events: true, treatment: false, photos: false },
    metricDefs: [
      { key: "srr", label: "熟睡呼吸次數 (SRR)", unit: "次/分", targetHigh: 30 },
      { key: "weight", label: "體重", unit: "kg" },
    ],
    redFlagChecklist: [
      "熟睡呼吸次數持續超過獸醫師設定警示值（通常 >30–35 次/分）",
      "出現張口呼吸、伸頸喘氣或舌頭發紫",
      "突然昏厥倒地或後肢冰冷無力",
    ],
  },
  {
    templateId: "tpl-diabetes",
    title: "糖尿病彈性照護（口服／注射／飲食皆適用）",
    categoryTag: "內分泌",
    description: "記錄血糖曲線與體重；治療模組可自由選擇口服新藥（如 SGLT2）、胰島素（明確區分 U-40 / U-100）或純飲食監測。",
    modules: { metrics: true, events: false, treatment: true, photos: false },
    metricDefs: [
      { key: "glucose", label: "居家血糖", unit: "mg/dL" },
      { key: "weight", label: "體重", unit: "kg" },
    ],
    treatmentDef: {
      label: "降血糖處置（口服藥／胰島素自選）",
      defaultSubstance: "依院所處方（口服 SGLT2 或胰島素）",
      defaultDose: "依院所設定劑量",
      syringeSpec: "不適用（口服／外用）",
      slots: ["08:00 早", "20:00 晚"],
      sites: ["口服不適用", "左肩胛", "右肩胛", "左側腹", "右側腹"],
      askFedBefore: true,
      preventDuplicate: true,
    },
    redFlagChecklist: [
      "突然異常虛弱、步態搖晃或站不穩",
      "眼神呆滯、對呼喚反應遲鈍或抽搐",
      "連續嘔吐、完全拒食或呼吸出現異常果香味",
    ],
  },
  {
    templateId: "tpl-htn",
    title: "系統性高血壓與眼底追蹤",
    categoryTag: "內科／眼科",
    description: "記錄收縮壓（附量測方式、袖帶、肢體、地點與緊張度備註）與眼底追蹤。",
    modules: { metrics: true, events: false, treatment: false, photos: true },
    metricDefs: [{ key: "sbp", label: "收縮壓 (SBP)", unit: "mmHg" }],
    redFlagChecklist: [
      "突然看不見、撞到東西或瞳孔異常放大",
      "步態不穩、意識改變或抽搐",
      "眼內出現肉眼可見出血",
    ],
  },
  {
    templateId: "tpl-epilepsy",
    title: "癲癇發作時間與神經日誌",
    categoryTag: "神經科",
    description: "發作當下無須勉強開碼錶，事後直接輸入發作時間點、持續分秒數、恢復分鐘數（選填）、外觀與誘因即可，亦可搭配給藥時段記錄。",
    modules: { metrics: false, events: true, treatment: true, photos: true },
    metricDefs: [],
    treatmentDef: {
      label: "抗癲癇藥物定時給藥",
      defaultSubstance: "依院所處方抗癲癇藥物",
      defaultDose: "依醫囑劑量",
      syringeSpec: "不適用（口服／外用）",
      slots: ["08:00 早", "20:00 晚"],
      askFedBefore: false,
      preventDuplicate: true,
    },
    redFlagChecklist: [
      "單次發作持續超過 5 分鐘",
      "24 小時內發生 2 次以上發作（叢集）",
      "兩次發作間隔中未恢復清醒意識",
    ],
  },
  {
    templateId: "tpl-eye-postop",
    title: "眼科／術後復原外觀比對",
    categoryTag: "眼科／術後",
    description: "追蹤術後傷口或眼部照片時間軸，可選配眼壓（IOP）數值紀錄。",
    modules: { metrics: true, events: false, treatment: false, photos: true },
    metricDefs: [{ key: "iop", label: "眼壓 (IOP)", unit: "mmHg" }],
    redFlagChecklist: [
      "眼睛突然緊閉睜不開、角膜發白混濁或劇烈紅腫",
      "術後傷口裂開、滲血或明顯化膿惡臭",
    ],
  },
];
