import type { AdviceLevel } from "./dailyThresholds.ts";

export const DEMO_AI_DAILY = {
  level: "triage" as AdviceLevel,
  text: "這週吃得變少，最後一天有勾選尿不出來。",
};

export const DEMO_AI_TASKS = ["每天早上點眼", "觀察食慾", "2026-12-15 回診"];

export const DEMO_WALK_STEPS = [
  "看每日紀錄和示範的一週資料",
  "看 AI 提醒，建議句由規則決定",
  "打開急診分流，示範紅燈",
  "打電話、看地圖、複製分享碼",
  "切到獸醫師端看收到的資料和白話說明",
  "看診後照護待辦和完成率",
];
