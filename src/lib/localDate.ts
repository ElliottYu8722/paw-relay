/** Calendar date in the device timezone. Do not use toISOString() for this. */
export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatLocalDateTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${formatLocalDate(date)}T${hours}:${minutes}:${seconds}`;
}

export function localMidnight(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, (month || 1) - 1, date || 1).getTime();
}

export interface StoredTime {
  /** What to show. Date-only values have no clock. */
  display: string;
  /** Local timestamp for sorting. Date-only values use local midnight. */
  stamp: number;
  date: string;
  dateOnly: boolean;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function fromParts(year: number, month: number, day: number, hours: number, minutes: number, seconds: number): StoredTime {
  const date = new Date(year, month - 1, day, hours, minutes, seconds);
  return {
    display: `${formatLocalDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`,
    stamp: date.getTime(),
    date: formatLocalDate(date),
    dateOnly: false,
  };
}

/** UTC ISO, local YYYY-MM-DDTHH:mm(:ss), "YYYY-MM-DD HH:mm", or date-only. */
export function readStoredTime(value: string): StoredTime {
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { display: raw, stamp: localMidnight(raw), date: raw, dateOnly: true };
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw) && !/[zZ]$/.test(raw) && !/[+-]\d{2}:?\d{2}$/.test(raw)) {
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (match) {
      return fromParts(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] || 0));
    }
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      display: `${formatLocalDate(parsed)} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`,
      stamp: parsed.getTime(),
      date: formatLocalDate(parsed),
      dateOnly: false,
    };
  }
  return { display: raw, stamp: 0, date: raw.slice(0, 10), dateOnly: false };
}
