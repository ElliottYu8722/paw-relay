export type IntakeLight = "open" | "busy" | "closed";

export interface ClinicListing {
  id: string;
  name: string;
  light: IntakeLight;
  phone: string;
  phoneDisplay: string;
  mapsQuery: string;
  note: string;
  sample: boolean;
}

/** 沒有公開的即時收診資料。這三筆只供示範，畫面上會標明。 */
export const SAMPLE_CLINICS: ClinicListing[] = [
  {
    id: "demo-open",
    name: "快樂動物醫院（示範）",
    light: "open",
    phone: "030001101",
    phoneDisplay: "03-000-1101",
    mapsQuery: "24小時動物醫院",
    note: "示範：現在可收。號碼是假的。",
    sample: true,
  },
  {
    id: "demo-busy",
    name: "夜間動物急診（示範）",
    light: "busy",
    phone: "030001102",
    phoneDisplay: "03-000-1102",
    mapsQuery: "動物急診",
    note: "示範：忙碌，仍請先打電話。",
    sample: true,
  },
  {
    id: "demo-closed",
    name: "社區動物醫院（示範）",
    light: "closed",
    phone: "030001103",
    phoneDisplay: "03-000-1103",
    mapsQuery: "動物醫院",
    note: "示範：目前不收急診。",
    sample: true,
  },
];

export const LIGHT_LABEL: Record<IntakeLight, string> = {
  open: "現在可收",
  busy: "忙碌",
  closed: "未收急診",
};
