export const CHAT_REMINDERS = [
  "獸醫師看診很忙，回覆可能要等一下，請不要連續催訊息。",
  "一次把狀況寫清楚（物種、年齡、開始時間、照片），比分成很多則好讀。",
  "留言不能代替看診；緊急狀況請直接就醫或打電話給醫院，不要等回覆。",
  "請尊重他人，不分享別人的個資。",
  "非看診時間的訊息，獸醫師可能隔天才回。",
];

export const BOARD_REMINDERS = [
  "獸醫師看診很忙，回覆可能要等一下，請不要連續催訊息。",
  "一次把狀況寫清楚（物種、年齡、開始時間、照片），比分成很多則好讀。",
  "留言不能代替看診；緊急狀況請直接就醫或打電話給醫院，不要等回覆。",
  "請尊重他人，不分享別人的個資。",
  "公開版大家都看得到，請不要貼電話、地址或檢驗報告全文。",
];

export const WAIT_HINT = "獸醫師可能正在看診，先稍等一下喔";
export const URGENT_HINT = "這段話聽起來比較急。請先打開急診判斷，或直接聯絡醫院，不要只等留言。";

export const RED_HINTS: { id: string; re: RegExp }[] = [
  { id: "R01", re: /喘|張口|呼吸很吃力|牙齦發紫/ },
  { id: "R02", re: /叫不醒|沒反應|沒有反應|倒下|站不起|癱/ },
  { id: "R03", re: /抽搐|抽筋/ },
  { id: "R04", re: /尿不出|滴尿|蹲砂盆/ },
  { id: "R06", re: /止不住血|血流不止|一直流血/ },
  { id: "R08", re: /車禍|從高處|被咬到/ },
  { id: "R09", re: /誤食|中毒|百合|巧克力/ },
  { id: "R10", re: /中暑|悶在車/ },
  { id: "R11", re: /蛇咬|被蜂螫|被螫/ },
];

export function matchingRedRules(text: string): string[] {
  return RED_HINTS.filter((item) => item.re.test(text)).map((item) => item.id);
}

export interface NudgeMessage {
  senderRole: "owner" | "vet";
  text: string;
  createdAt: string;
}

/** 連續 3 則以上、約 10 分鐘沒有獸醫回覆時提醒；急症關鍵字另外建議去急診。 */
export function ownerNudge(messages: NudgeMessage[], now: number): { wait: boolean; urgent: boolean; rules: string[] } {
  const ordered = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const tail: NudgeMessage[] = [];
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    if (ordered[i].senderRole !== "owner") break;
    tail.push(ordered[i]);
  }
  tail.reverse();
  const rules = [...new Set(tail.flatMap((item) => matchingRedRules(item.text)))];
  const oldest = tail[0] ? Date.parse(tail[0].createdAt) : now;
  const waited = tail.length >= 3 && now - oldest >= 10 * 60 * 1000;
  return { wait: waited, urgent: rules.length > 0, rules };
}

export function formatWait(ms: number): string {
  if (ms < 60_000) return "剛剛";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `已等 ${minutes} 分鐘`;
  return `已等 ${Math.floor(minutes / 60)} 小時`;
}
