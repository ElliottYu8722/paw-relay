import { formatLocalDate } from "./localDate.ts";

export const SENIOR_AGE_YEARS = 7;
export const SENIOR_CHECK_MONTHS = 6;
export const SENIOR_CHECK_NOTE = "草案，待學姐／仁雋確認。熟齡貓犬約每 6 個月一次一般健檢，不是疾病篩檢名稱。";

export function seniorDefault(ageYears: number | null): boolean {
  return ageYears !== null && ageYears >= SENIOR_AGE_YEARS;
}

export function nextSeniorCheck(today: string, months = SENIOR_CHECK_MONTHS): string {
  const date = new Date(`${today}T00:00:00`);
  date.setMonth(date.getMonth() + months);
  return formatLocalDate(date);
}
