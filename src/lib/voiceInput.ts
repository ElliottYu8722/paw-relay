export const KEYBOARD_DICTATION_HINT =
  "目前瀏覽器不支援網頁語音辨識，可直接點輸入框用手機鍵盤的麥克風語音輸入";

export interface SpeechAlternative {
  transcript?: string;
}

export interface SpeechResultRow {
  isFinal?: boolean;
  0?: SpeechAlternative;
}

export interface SpeechResultEvent {
  results?: { length: number; [index: number]: SpeechResultRow };
}

export interface SpeechErrorEvent {
  error?: string;
}

export interface SpeechEngine {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
}

export type SpeechConstructor = new () => SpeechEngine;

export function recognitionConstructor(
  scope: { SpeechRecognition?: SpeechConstructor; webkitSpeechRecognition?: SpeechConstructor } | null
): SpeechConstructor | null {
  if (!scope) return null;
  return scope.SpeechRecognition || scope.webkitSpeechRecognition || null;
}

export function speechErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
      return "沒有麥克風權限。請到手機設定允許瀏覽器使用麥克風，或點輸入框用鍵盤上的麥克風。";
    case "service-not-allowed":
      return "這個瀏覽器不允許網頁語音辨識。請點輸入框，用手機鍵盤上的麥克風。";
    case "audio-capture":
      return "找不到麥克風。請點輸入框，用手機鍵盤上的麥克風。";
    case "no-speech":
      return "沒有聽到聲音，請靠近一點再試一次。";
    case "network":
      return "語音辨識需要網路，請確認連上線再試。";
    case "aborted":
      return "";
    case "unsupported":
      return KEYBOARD_DICTATION_HINT;
    default:
      return "語音辨識沒有開始。請點輸入框，用手機鍵盤上的麥克風。";
  }
}

/** iOS Safari rejects continuous recognition. Keep this false and start() inside the click. */
export function configureRecognition(engine: SpeechEngine): void {
  engine.lang = "zh-TW";
  engine.continuous = false;
  engine.interimResults = true;
}

export function startRecognition(engine: { start: () => void }): { ok: true } | { ok: false, message: string } {
  try {
    engine.start();
    return { ok: true };
  } catch (_error) {
    return { ok: false, message: speechErrorMessage("start-failed") };
  }
}

export function transcriptsFrom(event: SpeechResultEvent): { interim: string; finalText: string } {
  const results = event.results;
  if (!results) return { interim: "", finalText: "" };
  let interim = "";
  let finalText = "";
  for (let index = 0; index < results.length; index += 1) {
    const row = results[index];
    const text = row?.[0]?.transcript?.trim() || "";
    if (!text) continue;
    if (row.isFinal) finalText = `${finalText}${finalText ? " " : ""}${text}`;
    else interim = `${interim}${interim ? " " : ""}${text}`;
  }
  return { interim, finalText };
}
