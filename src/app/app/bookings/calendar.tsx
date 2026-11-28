import Link from "next/link";
import type { Locale } from "@/lib/i18n/dictionaries";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { addDays, weekdayOf } from "@/server/booking-engine/time";

const intl = (locale: Locale) => (locale === "es" ? "es-US" : "en-US");
/** Read a local date at noon UTC, so formatting never shifts it a day. */
const noon = (date: string) => new Date(`${date}T12:00:00Z`);

/** "2026-11" → the first day, and the first day of the next month. */
export function monthBounds(month: string): { first: string; next: string } {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { first: `${month}-01`, next: `${next}-01` };
}
function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * The month grid (Sunday first, the US week). Every day is a link to `?date=`; the chosen day is
 * filled ink, today has a ring, and a small dot marks a day with Bookings. Server-rendered: no
 * client state, the URL is the state.
 */
export function MonthCalendar(props: {
  locale: Locale;
  date: string;
  today: string;
  counts: Map<string, number>;
  href: (date: string) => string;
}) {
  const { locale, date, today, counts } = props;
  const b = dictionaries[locale].bookingsTab;
  const month = date.slice(0, 7);
  const { first, next } = monthBounds(month);
  const days: string[] = [];
  for (let d = first; d < next; d = addDays(d, 1)) days.push(d);
  const lead = weekdayOf(first); // 0 = Sunday
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    noon(addDays("2026-11-01", i)).toLocaleDateString(intl(locale), { timeZone: "UTC", weekday: "narrow" }),
  );
  const title = noon(first).toLocaleDateString(intl(locale), { timeZone: "UTC", month: "long", year: "numeric" });
  // ‹ › land on the 1st of that month, or on today when today is in it.
  const jump = (m: string) => (today.slice(0, 7) === m ? today : `${m}-01`);
  const arrow =
    "press inline-grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  return (
    <section aria-label={b.calendarLabel} className="card-depth rounded-2xl border border-line bg-surface p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2 pb-2">
        <Link href={props.href(jump(prevMonth(month)))} scroll={false} className={arrow} aria-label={b.prevMonth}>
          <Chevron dir="left" />
        </Link>
        <h2 className="text-base font-semibold capitalize" aria-live="polite">
          {title}
        </h2>
        <Link href={props.href(jump(next.slice(0, 7)))} scroll={false} className={arrow} aria-label={b.nextMonth}>
          <Chevron dir="right" />
        </Link>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted uppercase">
        {weekdays.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-y-1">
        {Array.from({ length: lead }, (_, i) => (
          <li key={`lead-${i}`} aria-hidden="true" />
        ))}
        {days.map((d) => {
          const n = counts.get(d) ?? 0;
          const on = d === date;
          const isToday = d === today;
          const label = noon(d).toLocaleDateString(intl(locale), { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
          return (
            <li key={d} className="flex justify-center">
              <Link
                href={props.href(d)}
                scroll={false}
                data-date={d}
                aria-current={on ? "date" : undefined}
                aria-label={`${isToday ? `${b.today}, ` : ""}${b.dayButton(label, n)}`}
                className={`relative flex h-11 w-11 flex-col items-center justify-center rounded-full text-sm tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                  on ? "bg-ink font-semibold text-paper" : isToday ? "font-semibold text-ink ring-1 ring-ink ring-inset hover:bg-raised" : "text-ink hover:bg-raised"
                }`}
              >
                <span>{Number(d.slice(8))}</span>
                <span
                  aria-hidden="true"
                  className={`absolute bottom-1.5 size-1 rounded-full ${n > 0 ? (on ? "bg-paper" : "bg-ink/55") : "bg-transparent"}`}
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d={dir === "right" ? "M7.5 4.5 13 10l-5.5 5.5" : "M12.5 4.5 7 10l5.5 5.5"} />
    </svg>
  );
}
