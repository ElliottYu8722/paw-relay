const DISEASE_WORDS = [
  "脾肝破裂內出血",
  "脾肝破裂",
  "脾臟破裂",
  "肝臟破裂",
  "內臟破裂",
  "膀胱破裂",
  "顱內出血",
  "內出血",
  "腦震盪",
  "鬱血性心衰竭",
  "肥厚性心肌病",
  "貓下泌尿道症候群",
  "下泌尿道症候群",
  "下泌尿道阻塞",
  "泌尿道阻塞",
  "尿道阻塞",
  "急性膀胱炎",
  "膀胱炎",
  "急性腎損傷",
  "慢性腎病",
  "腎衰竭",
  "腎衰",
  "尿毒症",
  "尿毒",
  "過敏性休克",
  "喉頭水腫",
  "肺水腫",
  "心衰竭",
  "心肌病",
  "心律不整",
  "心臟病",
  "椎間盤突出",
  "胃擴張",
  "胃扭轉",
  "胃翻轉",
  "動脈栓塞",
  "血栓",
  "栓塞",
  "氣胸",
  "血胸",
  "肝脂質",
  "脂肪肝",
  "細小病毒",
  "小病毒",
  "敗血症",
  "敗血",
  "子宮蓄膿",
  "子宮積膿",
  "角膜潰瘍",
  "視網膜剝離",
  "青光眼",
  "糖尿病",
  "高血壓",
  "癲癇重積",
  "癲癇",
  "腦膜炎",
  "胰臟炎",
  "胰腺炎",
  "腸炎",
  "肺炎",
  "腫瘤",
  "癌症",
  "低血糖",
  "高血鉀",
  "貧血",
  "黃疸",
  "休克",
  "中毒",
];

const DRUG_WORDS = ["Amoxicillin", "阿莫西林", "Ibuprofen", "布洛芬", "Acetaminophen", "普拿疼", "Paracetamol"];

const FALLBACK = "這段不能顯示。這個工具不寫病名，也不寫怎麼用藥。";

export interface FilteredText {
  text: string;
  stripped: boolean;
}

const CLAUSE_HAZARD_PATTERNS: RegExp[] = [
  /(?<!不是)診斷為?/,
  /確診/,
  /可能是/,
  /建議(?:服用|使用|餵|投與|給予|給藥|用藥|投藥|口服|施打|注射)/,
  /每[日天]\s*\d+\s*次/,
  /\d+(?:\.\d+)?\s*(?:mg|mL|ml|毫克|錠|顆|片)/i,
  /處方/,
];

function containsOwnerHazard(segment: string): boolean {
  const lower = segment.toLowerCase();
  for (const word of DISEASE_WORDS) {
    if (segment.includes(word)) return true;
  }
  for (const word of DRUG_WORDS) {
    if (lower.includes(word.toLowerCase())) return true;
  }
  return CLAUSE_HAZARD_PATTERNS.some((re) => re.test(segment));
}

function stripHazardParentheticals(line: string): string {
  return line
    .replace(/（[^（）]*）/g, (m) => (containsOwnerHazard(m) ? "" : m))
    .replace(/\([^()]*\)/g, (m) => (containsOwnerHazard(m) ? "" : m));
}

/** 飼主看得到的 AI 文字。病名、診斷句、藥名和劑量都會整段／整子句拿掉，不留殘句。 */
export function filterOwnerText(raw: string): FilteredText {
  const normalized = raw
    .replace(/[「」『』][。．、，\s]*[「」『』]/g, "")
    .replace(/\r\n/g, "\n");

  const keptLines: string[] = [];
  for (const rawLine of normalized.split("\n")) {
    const bulletMatch = rawLine.match(/^(\s*[•\-]\s*)/);
    const bullet = bulletMatch ? bulletMatch[1] : "";
    const body = stripHazardParentheticals(bullet ? rawLine.slice(bullet.length) : rawLine);

    const tokens = body.match(/[^，。；！？!?]+[，。；！？!?]?/g) || [];
    const safeTokens = tokens.filter((tok) => !containsOwnerHazard(tok));

    let rebuilt = safeTokens
      .join("")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/[，、]{2,}/g, "，")
      .replace(/^[，。、；：:\s]+/g, "")
      .replace(/[，、；：:\s]+$/g, "")
      .trim();

    if (rebuilt.replace(/[^\u4e00-\u9fffA-Za-z]/g, "").length >= 2) {
      if (bullet) rebuilt = `${bullet.trimEnd()} ${rebuilt}`;
      keptLines.push(rebuilt);
    }
  }

  const text = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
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
