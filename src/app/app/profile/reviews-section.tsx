"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { setReviewHiddenAction } from "./reviews-actions";

export type ReviewRow = {
  id: string;
  authorName: string | null;
  barberName: string;
  serviceName: string;
  rating: number;
  body: string;
  createdAt: string;
  hidden: boolean;
};

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

function Stars({ n, label }: { n: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex gap-0.5 text-ink">
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill={i <= n ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" opacity={i <= n ? 1 : 0.35}>
          <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8L12 3.5Z" />
        </svg>
      ))}
    </span>
  );
}

/**
 * Owner's reviews list on the Profile tab: stars, who, with which Barber and Service, the
 * date (New York), the text and a Hide / Show toggle. Hidden rows are dimmed and tagged.
 */
export function ReviewsSection({ shopId, locale, timezone, rows }: { shopId: string; locale: Locale; timezone: string; rows: ReviewRow[] }) {
  const r = dictionaries[locale].profileTab.reviews;
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, start] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(rows, (cur, change: { id: string; hidden: boolean }) =>
    cur.map((x) => (x.id === change.id ? { ...x, hidden: change.hidden } : x)),
  );
  const date = new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { timeZone: timezone, month: "short", day: "numeric", year: "numeric" });

  const toggle = (row: ReviewRow & { hidden: boolean }) => {
    if (pendingId) return;
    setError(null);
    setPendingId(row.id);
    start(async () => {
      setOptimistic({ id: row.id, hidden: !row.hidden });
      const res = await setReviewHiddenAction({ shopId, reviewId: row.id, hidden: !row.hidden });
      if (!res.ok) setError(r.errors[res.code as keyof typeof r.errors] ?? r.errors.UNKNOWN);
      setPendingId(null);
    });
  };

  return (
    <section aria-labelledby="reviews-title" className="flex flex-col gap-2" data-testid="reviews-section">
      <h2 id="reviews-title" className="px-4 text-sm font-medium text-muted">
        {r.title}
      </h2>
      <p className="px-4 text-sm leading-relaxed text-muted">{r.intro}</p>
      {error && (
        <Notice role="alert">
          <p>{error}</p>
        </Notice>
      )}
      {optimistic.length === 0 ? (
        <p className="c-card rounded-[1.25rem] px-5 py-4 text-sm leading-relaxed text-muted" data-testid="reviews-empty">
          {r.empty}
        </p>
      ) : (
        <ul className="c-card divide-y divide-line overflow-hidden rounded-[1.25rem]">
          {optimistic.map((row) => {
            const who = row.authorName ?? r.client;
            return (
              <li key={row.id} className="flex flex-col gap-2 px-5 py-4" data-testid="review-row" data-hidden={row.hidden}>
                <div className={`flex flex-col gap-2 ${row.hidden ? "opacity-60" : ""}`}>
                  <div className="flex items-center justify-between gap-3">
                    <Stars n={row.rating} label={r.stars(row.rating)} />
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {row.hidden && <span className="rounded-full border border-line px-2.5 py-0.5 font-medium">{r.hidden}</span>}
                      <time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time>
                    </span>
                  </div>
                  <p className="font-semibold">{who}</p>
                  <p className="text-sm text-muted">{r.with(row.barberName, row.serviceName)}</p>
                  {row.body && <p className="leading-relaxed break-words">{row.body}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => toggle(row)}
                  disabled={pendingId === row.id}
                  aria-label={row.hidden ? r.showLabel(who) : r.hideLabel(who)}
                  className={`press mt-1 inline-flex min-h-12 items-center justify-center self-start rounded-xl border border-line px-5 font-medium transition-colors hover:bg-raised disabled:opacity-60 ${focusRing}`}
                >
                  {row.hidden ? r.show : r.hide}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
