import { Medication, PetProfile, PreventionRecord } from "@/types/pet";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function parseSlotHourMinute(slot: string): { hour: number; minute: number } {
  const match = slot.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    return {
      hour: Math.min(23, Math.max(0, Number(match[1]))),
      minute: Math.min(59, Math.max(0, Number(match[2]))),
    };
  }
  if (slot.includes("晚") || slot.includes("夜")) return { hour: 20, minute: 0 };
  if (slot.includes("午")) return { hour: 13, minute: 0 };
  return { hour: 8, minute: 0 };
}

/**
 * Generates and downloads a real RFC-5545 .ics calendar file so iPhone & Android
 * users get real native system alarm notifications for each daily medication slot.
 */
export function downloadMedicationCalendarIcs(pet: PetProfile, med: Medication) {
  const now = new Date();
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());

  const events = med.slots.map((slot, idx) => {
    const { hour, minute } = parseSlotHourMinute(slot);
    const dtStart = `${y}${m}${d}T${pad2(hour)}${pad2(minute)}00`;
    const endMin = minute + 15;
    const endH = hour + Math.floor(endMin / 60);
    const dtEnd = `${y}${m}${d}T${pad2(endH % 24)}${pad2(endMin % 60)}00`;
    const summary = `[${pet.name} 用藥提醒] ${med.name}${med.eyeSide ? ` (${med.eyeSide})` : ""} ${med.dosage}`;
    const desc = `途徑：${med.route}\\n頻次：${med.frequencyText}\\n開立院所：${med.prescribingClinic}\\n提醒：請先確認 PawRelay 家庭共享紀錄避免重複給藥。`;

    return [
      "BEGIN:VEVENT",
      `UID:pawrelay-${med.id}-${idx}@pawrelay.app`,
      `DTSTAMP:${y}${m}${d}T${pad2(now.getHours())}${pad2(now.getMinutes())}00`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      "RRULE:FREQ=DAILY;COUNT=30",
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT5M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${summary}`,
      "END:VALARM",
      "END:VEVENT",
    ].join("\r\n");
  });

  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PawRelay//Veterinary Care Reminders//ZH",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${pet.name}-${med.name}-用藥提醒.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadPreventionCalendarIcs(pet: PetProfile, rec: PreventionRecord) {
  if (!rec.nextDue) return;
  const cleanDate = rec.nextDue.replace(/-/g, "");
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}T${pad2(
    now.getHours()
  )}${pad2(now.getMinutes())}00`;
  const summary = `[${pet.name} 預防保健提醒] ${rec.label}`;
  const desc = `上次施打／投藥日：${rec.dateGiven}\\n院所：${rec.clinicName || "居家／原院所"}\\n備註：${rec.note || "請依期安排施打或投藥"}`;

  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PawRelay//Prevention Reminders//ZH",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:pawrelay-prev-${rec.id}@pawrelay.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${cleanDate}T093000`,
    `DTEND:${cleanDate}T100000`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${desc}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${summary}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${pet.name}-${rec.label}-到期提醒.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
