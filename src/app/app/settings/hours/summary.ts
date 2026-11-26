import type { Locale } from "@/lib/i18n/dictionaries";
import { dictionaries } from "@/lib/i18n/dictionaries";

export type HourRow = { weekday: number; start_time: string; end_time: string };

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

/** "09:00:00" → "9:00 AM" (or "9:00 a. m." in Spanish). */
function clock(t: string, locale: Locale) {
  const [h, m] = t.split(":").map(Number);
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(locale === "es" ? "es-US" : "en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** One Barber's week as a short line: "Mon–Fri 9:00 AM–7:00 PM · Sat–Sun closed". Breaks are not shown. */
export function summarizeWeek(rows: HourRow[], locale: Locale): string {
  const h = dictionaries[locale].settings.hoursPage;
  if (rows.length === 0) return h.notWorking;
  const byDay = new Map(rows.map((r) => [r.weekday, r]));
  const state = (wd: number) => {
    const r = byDay.get(wd);
    return r ? `${clock(r.start_time, locale)}–${clock(r.end_time, locale)}` : h.closedShort;
  };
  const groups: { from: number; to: number; text: string }[] = [];
  for (const wd of ORDER) {
    const text = state(wd);
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.to = wd;
    else groups.push({ from: wd, to: wd, text });
  }
  return groups.map((g) => `${g.from === g.to ? h.days[g.from] : `${h.days[g.from]}–${h.days[g.to]}`} ${g.text}`).join(" · ");
}
