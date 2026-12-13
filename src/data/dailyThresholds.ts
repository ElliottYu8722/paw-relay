/**
 * 每日紀錄的比例門檻。全部是草案，不是臨床標準。
 * reviewNote 給審規則的人看，飼主畫面不顯示。
 */
export interface DailyThreshold {
  id: string;
  title: string;
  reviewNote: string;
}

export const DAILY_THRESHOLDS: DailyThreshold[] = [
  {
    id: "WT-WEEK",
    title: "體重和大約一週前相比",
    reviewNote: "草案，待學姐/仁雋確認。非估計體重，絕對變化 ≥5% 建議回診，≥10% 建議打開急診清單。不拿來診斷。",
  },
  {
    id: "AP-LOW",
    title: "連續吃得少",
    reviewNote: "草案，待學姐/仁雋確認。連續 2 天剩大半或幾乎沒吃建議回診，連續 3 天建議打開急診清單。",
  },
  {
    id: "LITTER-DROP",
    title: "貓砂結塊變少",
    reviewNote: "草案，待學姐/仁雋確認。今天結塊數不大於近 7 天平均的一半，且平均至少 2，建議回診。",
  },
  {
    id: "VOMIT",
    title: "嘔吐次數",
    reviewNote: "草案，待學姐/仁雋確認。單日 2 次建議回診；單日 3 次或連續 2 天都有吐，建議打開急診清單。",
  },
  {
    id: "URINE-BLOCK",
    title: "一直蹲砂盆或尿不出來",
    reviewNote: "草案，待學姐/仁雋確認。勾了就建議打開急診清單，並對到既有紅燈 R04，不另建規則。",
  },
];

export type AdviceLevel = "watch" | "recheck" | "triage";

export const ADVICE_LABEL: Record<AdviceLevel, string> = {
  watch: "繼續觀察",
  recheck: "建議近期回診",
  triage: "建議打開急診清單",
};

export const ADVICE_RANK: Record<AdviceLevel, number> = {
  watch: 0,
  recheck: 1,
  triage: 2,
};
