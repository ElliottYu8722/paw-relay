import { formatLocalDate, formatLocalDateTime, localMidnight, readStoredTime } from "./localDate.ts";

export type DayPeriod = "morning" | "noon" | "afternoon" | "evening" | "night";

export const PERIODS: { id: DayPeriod; label: string; midHour: number; midMinute: number }[] = [
  { id: "morning", label: "早上", midHour: 7, midMinute: 30 },
  { id: "noon", label: "中午", midHour: 12, midMinute: 0 },
  { id: "afternoon", label: "下午", midHour: 15, midMinute: 30 },
  { id: "evening", label: "晚上", midHour: 20, midMinute: 0 },
  { id: "night", label: "半夜", midHour: 1, midMinute: 30 },
];

export function periodLabel(period: DayPeriod | undefined): string {
  return PERIODS.find((item) => item.id === period)?.label || "";
}

/** 早上 05–10、中午 11–13、下午 14–17、晚上 18–22、半夜 23–04。 */
export function currentPeriod(now = new Date()): DayPeriod {
  const hour = now.getHours();
  if (hour >= 23 || hour <= 4) return "night";
  if (hour <= 10) return "morning";
  if (hour <= 13) return "noon";
  if (hour <= 17) return "afternoon";
  return "evening";
}

export interface RecordClock {
  recordDate: string;
  period: DayPeriod;
  exactTime: string;
  savedAt: string;
  backfilled: boolean;
}

export function defaultRecordTime(now = new Date()): RecordClock {
  return {
    recordDate: formatLocalDate(now),
    period: currentPeriod(now),
    exactTime: "",
    savedAt: formatLocalDateTime(now),
    backfilled: false,
  };
}

export function shiftDate(day: string, count: number): string {
  const date = new Date(localMidnight(day));
  date.setDate(date.getDate() + count);
  return formatLocalDate(date);
}

export function withChoice(clock: RecordClock, patch: Partial<Pick<RecordClock, "recordDate" | "period" | "exactTime">>, now = new Date()): RecordClock {
  const next = { ...clock, ...patch, savedAt: formatLocalDateTime(now) };
  next.backfilled = next.recordDate !== formatLocalDate(now) || next.period !== currentPeriod(now);
  return next;
}

export function recordDisplay(input: { recordDate: string; period?: DayPeriod; exactTime?: string }): string {
  const [, month, day] = input.recordDate.split("-");
  const short = `${month}/${day}`;
  if (input.exactTime) return `${short} ${input.exactTime}`;
  const label = periodLabel(input.period);
  if (label) return `${short} ${label}`;
  return input.recordDate;
}

export function recordSortStamp(input: { recordDate: string; period?: DayPeriod; exactTime?: string; savedAt?: string }): number {
  const [year, month, day] = input.recordDate.split("-").map(Number);
  if (input.exactTime && /^\d{2}:\d{2}$/.test(input.exactTime)) {
    const [hours, minutes] = input.exactTime.split(":").map(Number);
    return new Date(year, month - 1, day, hours, minutes, 0).getTime();
  }
  const period = PERIODS.find((item) => item.id === input.period);
  if (period) return new Date(year, month - 1, day, period.midHour, period.midMinute, 0).getTime();
  if (input.savedAt) return readStoredTime(input.savedAt).stamp;
  return localMidnight(input.recordDate);
}

export function logDate(log: { date: string; recordDate?: string }): string {
  return log.recordDate || log.date;
}
