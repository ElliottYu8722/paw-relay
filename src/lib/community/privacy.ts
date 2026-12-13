const PHONE = /(?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}|\b0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINE = /(?:line(?:\.me\/\S+|[\s:：]*id)?|加賴)[\s:：]*[A-Za-z0-9._@-]{3,}/gi;
const LAB_PAIR = /\b(?:GLU|BUN|CREA|ALT|AST|HCT|HGB|WBC|PLT|SDMA|NA|K|CL|CA)\b\s*[：:]?\s*\d+(?:\.\d+)?(?:\s*(?:mg\/dL|mmol\/L|g\/dL|%|U\/L))?/gi;

const BANNED = ["幹你娘", "操你媽", "傻逼", "fuck", "shit"];

export interface CleanedText {
  text: string;
  removed: string[];
  blocked: string | null;
}

export function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.floor((body.replace(/=+$/, "").length * 3) / 4);
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

/** 公開版送出前拿掉電話、信箱、LINE 和檢驗數字。 */
export function cleanPublicText(raw: string): CleanedText {
  const removed: string[] = [];
  let text = raw;
  if (PHONE.test(text)) removed.push("電話");
  PHONE.lastIndex = 0;
  text = text.replace(PHONE, "（已隱藏電話）");
  if (EMAIL.test(text)) removed.push("信箱");
  EMAIL.lastIndex = 0;
  text = text.replace(EMAIL, "（已隱藏信箱）");
  if (LINE.test(text)) removed.push("LINE");
  LINE.lastIndex = 0;
  text = text.replace(LINE, "（已隱藏 LINE）");
  const labHits = text.match(LAB_PAIR);
  LAB_PAIR.lastIndex = 0;
  if (labHits && labHits.length >= 2) {
    removed.push("檢驗數字");
    text = text.replace(LAB_PAIR, "").replace(/[、,，]{2,}/g, "，");
    text = `${text}（已隱藏檢驗數字）`;
  }
  text = text.replace(/[ \t]{2,}/g, " ").trim();
  const blocked = spamReason(text);
  return { text, removed: unique(removed), blocked };
}

export function spamReason(text: string): string | null {
  const lower = text.toLowerCase();
  if (BANNED.some((word) => lower.includes(word))) return "這則沒有送出。請換個說法。";
  if (/(.)\1{11,}/u.test(text)) return "這則很像重複洗版，沒有送出。";
  const links = text.match(/https?:\/\//gi);
  if (links && links.length > 5) return "連結太多，沒有送出。";
  return null;
}
