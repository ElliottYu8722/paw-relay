export type AiExplainKind = "symptoms" | "photo" | "ocr" | "previsit" | "plain" | "draft" | "daily" | "tasks";

export interface AiExplainCard {
  title: string;
  read: string;
  did: string;
  output: string;
  rules: string;
  confirm: string;
}

export const AI_EXPLAIN: Record<AiExplainKind, AiExplainCard> = {
  symptoms: {
    title: "文字怎麼對到清單",
    read: "讀了你打的那段話。",
    did: "把話對到現有的急診清單題號。",
    output: "建議先勾哪些題。",
    rules: "紅黃綠燈只由你留下的勾和規則決定，AI 不能改燈。",
    confirm: "請你自己確認或取消勾選。",
  },
  photo: {
    title: "照片怎麼找症狀",
    read: "讀了你拍的狀況照。",
    did: "只在目錄裡找照片上看得到的項目。",
    output: "先勾上看得到的題，並標請你確認。",
    rules: "燈號只看你確認後留下的勾。呼吸和精神要自己點。",
    confirm: "請你看過再決定要不要留著。",
  },
  ocr: {
    title: "照片上的數字",
    read: "讀了檢驗單或藥袋的照片。",
    did: "把看得懂的數字整理出來。",
    output: "給你改的欄位，不是診斷。",
    rules: "危急值是否要升級，由規則表決定。",
    confirm: "請你對過原件再存。",
  },
  previsit: {
    title: "到院前整理",
    read: "讀了你的主訴、勾選和檢驗數字。",
    did: "改寫成短句給獸醫看。",
    output: "一段整理，沒有病名和用藥指示。",
    rules: "燈號已由規則決定，整理不能改燈。",
    confirm: "送出前你可以再看一次。",
  },
  plain: {
    title: "診後白話",
    read: "讀了獸醫自己寫的紀錄。",
    did: "拿掉病名和用藥劑量，改成較短的句子。",
    output: "給飼主看的草稿。",
    rules: "不新增獸醫沒寫的建議。",
    confirm: "獸醫看過才寫進日記。",
  },
  draft: {
    title: "回覆草稿",
    read: "讀了這則對話和飼主授權的資料。",
    did: "寫一段短回覆草稿。",
    output: "放進輸入框的文字，不會自己送出。",
    rules: "不寫病名、不寫藥。",
    confirm: "獸醫改完才送出。",
  },
  daily: {
    title: "每日評估",
    read: "讀了這隻的每日紀錄。",
    did: "描述數字變化。",
    output: "建議句由規則等級決定，AI 只補充變化說明。",
    rules: "門檻是草案。AI 不能把建議改得更輕。",
    confirm: "這不是診斷。急的狀況請打開急診清單。",
  },
  tasks: {
    title: "醫囑轉待辦",
    read: "只讀獸醫剛剛寫的文字。",
    did: "拆成給藥、觀察、回診等待辦草稿。",
    output: "草稿。藥名必須是獸醫原文裡就有的字。",
    rules: "App 不決定用什麼藥。",
    confirm: "獸醫確認後才送到飼主的提醒。",
  },
};

export function explainHasSecrets(card: AiExplainCard): boolean {
  const text = Object.values(card).join("\n");
  return /GEMINI|API_KEY|AIza|提示詞全文/.test(text);
}
