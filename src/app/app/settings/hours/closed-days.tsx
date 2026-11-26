"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { dictionaries, formatDay, type Locale } from "@/lib/i18n/dictionaries";
import { addClosedDayAction, removeClosedDayAction } from "./actions";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * The Shop's upcoming closed days as one grouped card (each removable, 56px rows) and a native
 * date input to add one. A day with live Bookings is refused: a neutral Notice with a link to that day.
 */
export function ClosedDays({ shopId, locale, today, days }: { shopId: string; locale: Locale; today: string; days: string[] }) {
  const h = dictionaries[locale].settings.hoursPage;
  const router = useRouter();
  const [date, setDate] = useState("");
  const [error, setError] = useState<{ text: string; day?: string } | null>(null);
  const [status, setStatus] = useState("");
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<string | null>(null);
  const errText = (code: string) => h.errors[code as keyof typeof h.errors] ?? h.errors.UNKNOWN;

  function add() {
    if (!date) return setError({ text: h.errors.DATE_REQUIRED });
    if (date < today) return setError({ text: h.errors.DAY_PAST });
    setError(null);
    setStatus("");
    start(async () => {
      const res = await addClosedDayAction({ shopId, date });
      if (res.ok) {
        setStatus(h.closedAdded(formatDay(date, locale)));
        setDate("");
        router.refresh();
      } else setError({ text: errText(res.code), day: res.code === "DAY_HAS_BOOKINGS" ? date : undefined });
    });
  }

  function remove(day: string) {
    setError(null);
    setStatus("");
    setRemoving(day);
    start(async () => {
      const res = await removeClosedDayAction({ shopId, date: day });
      setRemoving(null);
      if (res.ok) {
        setStatus(h.closedRemoved(formatDay(day, locale)));
        router.refresh();
      } else setError({ text: errText(res.code) });
    });
  }

  return (
    <section aria-labelledby="closed-days-title" className="flex flex-col gap-4">
      <h2 id="closed-days-title" className="text-xl font-semibold tracking-tight">
        {h.closedTitle}
      </h2>

      {days.length === 0 ? (
        <p className="max-w-prose text-muted">{h.closedEmpty}</p>
      ) : (
        <ul aria-label={h.closedList} className="c-card divide-y divide-line overflow-hidden rounded-[1.25rem]">
          {days.map((d) => (
            <li key={d} data-testid="closed-day" className="flex min-h-14 items-center gap-3 pl-4 pr-2">
              <span className="min-w-0 flex-1 font-medium">{formatDay(d, locale)}</span>
              <button
                type="button"
                aria-label={h.closedRemoveLabel(formatDay(d, locale))}
                aria-busy={removing === d}
                disabled={pending}
                onClick={() => remove(d)}
                className={`inline-grid h-12 w-12 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-raised hover:text-ink disabled:opacity-60 ${focusRing}`}
              >
                <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="h-5 w-5">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        noValidate
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="flex min-w-0 flex-col gap-1.5 sm:w-56">
          <span className="text-sm font-medium">{h.closedDate}</span>
          <input
            type="date"
            name="closed-date"
            className="field font-mono tabular-nums"
            min={today}
            value={date}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "closed-error" : undefined}
            onChange={(e) => {
              setDate(e.target.value);
              if (error) setError(null);
            }}
          />
        </label>
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={pending} aria-busy={pending && !removing}>
          {pending && !removing ? h.closedAdding : h.closedAdd}
        </button>
      </form>

      {error && (
        <Notice role="alert" id="closed-error">
          <p>{error.text}</p>
          {error.day && (
            <Link
              href={`/app/day?date=${error.day}`}
              className={`-ml-1 inline-flex min-h-11 items-center self-start rounded-md px-1 font-medium underline underline-offset-4 ${focusRing}`}
            >
              {h.openDay}
            </Link>
          )}
        </Notice>
      )}

      <p role="status" className="min-h-6 text-sm text-muted">
        {status}
      </p>
    </section>
  );
}
