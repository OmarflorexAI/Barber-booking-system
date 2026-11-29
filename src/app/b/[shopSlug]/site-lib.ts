import "server-only";
import type { Locale } from "@/lib/i18n/dictionaries";
import { getSql } from "@/server/db";
import { toLocal } from "@/server/booking-engine/time";

/** One weekday's opening window for the whole Shop: the earliest start and the latest end across its active Barbers. */
export type DayWindow = { open: string; close: string } | null;
/** Index 0 = Sunday .. 6 = Saturday, like `weekly_hours.weekday`. */
export type WeekHours = DayWindow[];

const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");

/** The Shop's weekly hours, merged from its active Barbers' hours (the Shop has no hours of its own). */
export async function getShopWeekHours(shopId: string): Promise<WeekHours> {
  const rows = await getSql()<{ weekday: number; open: string; close: string }[]>`
    select w.weekday, min(w.start_time)::text as open, max(w.end_time)::text as close
    from public.weekly_hours w
    join public.barbers b on b.id = w.barber_id and b.active
    where w.shop_id = ${shopId}
    group by w.weekday
  `;
  const week: WeekHours = Array.from({ length: 7 }, () => null);
  for (const r of rows) week[r.weekday] = { open: r.open, close: r.close };
  return week;
}

/** "09:00:00" -> "9:00 AM" (New York shops read 12-hour times in both languages). */
export function clock(t: string): string {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}

export function windowText(w: DayWindow, closed: string): string {
  return w ? `${clock(w.open)} – ${clock(w.close)}` : closed;
}

/** Monday first, the way a shop door sign reads. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function weekdayName(weekday: number, locale: Locale, style: "long" | "short"): string {
  // 2024-01-07 was a Sunday.
  return new Date(Date.UTC(2024, 0, 7 + weekday)).toLocaleDateString(intl(locale), { weekday: style, timeZone: "UTC" });
}

export function todayWeekday(now: Date, tz: string): number {
  return new Date(`${toLocal(now, tz).date}T12:00:00Z`).getUTCDay();
}

export function hasHours(week: WeekHours): boolean {
  return week.some(Boolean);
}

/** Runs of neighbouring days with the same hours: "Mon–Fri 9:00 AM – 7:00 PM". */
export function groupWeek(week: WeekHours, locale: Locale, closed: string): { days: string; text: string }[] {
  const groups: { first: number; last: number; text: string }[] = [];
  for (const wd of WEEK_ORDER) {
    const text = windowText(week[wd] ?? null, closed);
    const prev = groups[groups.length - 1];
    if (prev && prev.text === text) prev.last = wd;
    else groups.push({ first: wd, last: wd, text });
  }
  return groups.map((g) => ({
    days: g.first === g.last ? weekdayName(g.first, locale, "short") : `${weekdayName(g.first, locale, "short")}–${weekdayName(g.last, locale, "short")}`,
    text: g.text,
  }));
}

export const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
