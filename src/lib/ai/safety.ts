const DISEASE_WORDS = [
  "急性膀胱炎",
  "膀胱炎",
  "胃擴張",
  "胃扭轉",
  "尿道阻塞",
  "動脈栓塞",
  "血栓",
  "栓塞",
  "肝脂質",
  "脂肪肝",
  "細小病毒",
  "小病毒",
  "腎衰竭",
  "腎衰",
  "尿毒",
  "敗血症",
  "敗血",
  "子宮蓄膿",
  "子宮積膿",
  "青光眼",
  "糖尿病",
  "癲癇",
  "胰腺炎",
  "腸炎",
  "肺炎",
  "心臟病",
  "腫瘤",
  "癌症",
  "低血糖",
  "高血鉀",
  "貧血",
  "休克",
  "中毒",
];

const DRUG_WORDS = ["Amoxicillin", "阿莫西林", "Ibuprofen", "布洛芬", "Acetaminophen", "普拿疼", "Paracetamol"];

const FALLBACK = "這段不能顯示。這個工具不寫病名，也不寫怎麼用藥。";

export interface FilteredText {
  text: string;
  stripped: boolean;
}

/** 飼主看得到的 AI 文字。病名、診斷句、藥名和劑量都會拿掉。 */
export function filterOwnerText(raw: string): FilteredText {
  let text = raw;
  for (const word of [...DISEASE_WORDS, ...DRUG_WORDS]) {
    text = text.split(word).join("");
  }
  text = text
    .replace(/(?<!不是)診斷為?[^。\n]*/g, "")
    .replace(/確診[^。\n]*/g, "")
    .replace(/可能是[^。\n]{0,16}/g, "")
    .replace(/建議(服用|使用|餵|投與|給予)?[^。\n]*/g, "")
    .replace(/每[日天]\s*\d+\s*次[^。\n]*/g, "")
    .replace(/\d+(?:\.\d+)?\s*(?:mg|mL|ml|毫克|錠|顆|片)[^。\n]*/gi, "")
    .replace(/處方[^。\n]*/g, "")
    .replace(/[「」『』][。．、，\s]*[「」『』]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[，、]{2,}/g, "，")
    .replace(/\n{3,}/g, "\n\n");
  text = text
    .split("\n")
    .map((line) => line.replace(/^[，。、\s]+/g, "").replace(/[，、\s]+$/g, "").trim())
    .filter((line) => line.replace(/[^\u4e00-\u9fffA-Za-z]/g, "").length >= 2)
    .join("\n")
    .trim();
  const stripped = text !== raw.trim();
  if (!text) return { text: FALLBACK, stripped: true };
  return { text, stripped };
}

/** 藥袋、檢驗單上的短欄位。不套用「太短就整段隱藏」。 */
export function keepStructuredField(raw: string): string {
  const original = raw.trim();
  if (!original) return "";
  let text = original;
  const hadHazard = [...DISEASE_WORDS, ...DRUG_WORDS].some((word) => original.includes(word));
  for (const word of [...DISEASE_WORDS, ...DRUG_WORDS]) text = text.split(word).join("");
  text = text
    .replace(/(?<!不是)診斷為?\s*/g, "")
    .replace(/每[日天]\s*\d+\s*次/g, "")
    .replace(/\d+(?:\.\d+)?\s*(?:mg|mL|ml|毫克|錠|顆|片)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (hadHazard && text.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "").length <= 2) return "";
  return text;
}

const ADVICE_CUES = ["請隨時", "請留意", "請注意", "建議", "記得", "務必", "應該", "最好"];

/** 拿掉原文沒有的人名，以及原文沒有的叮嚀。 */
export function tightenPlainSummary(draft: string, source: string, petName = ""): FilteredText {
  const filtered = filterOwnerText(draft);
  const allowed = `${source}\n${petName}`.toLowerCase();
  const sentences = filtered.text
    .split(/(?<=[。！？\n])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const kept = sentences.filter((sentence) => {
    const latinNames = sentence.match(/[A-Z][a-z]{2,}/g) || [];
    if (latinNames.some((name) => !allowed.includes(name.toLowerCase()))) return false;
    if (ADVICE_CUES.some((cue) => sentence.includes(cue) && !source.includes(cue))) return false;
    return true;
  });
  let text = kept.join("").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) {
    const fromSource = filterOwnerText(source);
    text = fromSource.text === FALLBACK ? "" : fromSource.text;
  }
  if (!text) return { text: "請照獸醫原文照顧。", stripped: true };
  return { text, stripped: text !== draft.trim() };
}
