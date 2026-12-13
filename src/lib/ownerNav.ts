export const OWNER_PRIMARY_TABS = [
  { id: "today", label: "今天", shortLabel: "今天" },
  { id: "timeline", label: "時間線", shortLabel: "時間" },
  { id: "talk", label: "對話", shortLabel: "對話" },
  { id: "mine", label: "我的", shortLabel: "我的" },
] as const;

export type PrimaryTab = (typeof OWNER_PRIMARY_TABS)[number]["id"];
