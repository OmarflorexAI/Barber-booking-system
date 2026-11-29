"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Notice } from "@/components/notice";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";
import { StarIcon } from "./icons";
import { leaveReviewAction } from "./review-actions";

type Review = { rating: number; body: string };

/** Show the character counter once this few are left. */
const COUNTER_AT = 40;
const STARS = [1, 2, 3, 4, 5] as const;

/**
 * "How was your visit?" on the manage link, after a real visit (the server decides).
 * Five native radios drawn as stars (arrow keys work), optional text, one send. A saved
 * review is shown read-only. Stars are ink, never the barber red (red is for live signals).
 */
export function ReviewCard(props: {
  token: string;
  locale: Locale;
  barberName: string;
  /** "Marcus T." or null. */
  author: string | null;
  maxLength: number;
  existing: Review | null;
}) {
  const t = dictionaries[props.locale];
  const r = t.review;
  const router = useRouter();
  const ids = useId();
  const [saved, setSaved] = useState<{ review: Review; justNow: boolean } | null>(
    props.existing ? { review: props.existing, justNow: false } : null,
  );
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const errorRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  useEffect(() => {
    if (saved?.justNow) doneRef.current?.focus();
  }, [saved]);

  if (saved) {
    return (
      <section className="c-card flex flex-col gap-3 px-5 py-5" aria-labelledby={`${ids}-h`}>
        <h2 id={`${ids}-h`} ref={doneRef} tabIndex={-1} className="text-base font-semibold text-ink outline-none">
          {saved.justNow ? r.saved : r.yours}
        </h2>
        <Stars value={saved.review.rating} label={r.rated(saved.review.rating)} />
        {saved.review.body && <p className="text-[0.9375rem] leading-relaxed text-ink break-words">{saved.review.body}</p>}
        <p className="text-sm text-muted">{r.mayAppear}</p>
      </section>
    );
  }

  const left = props.maxLength - body.length;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) {
      setError(r.pickStars);
      return;
    }
    setError(null);
    start(async () => {
      const res = await leaveReviewAction(props.token, rating, body);
      if (res.ok) {
        setSaved({ review: { rating, body: body.replace(/\s+/g, " ").trim() }, justNow: true });
      } else {
        setError(t.errors[res.code] ?? t.errors.UNKNOWN);
        // Already reviewed elsewhere or no longer allowed: show the real state.
        if (res.code === "REVIEW_EXISTS" || res.code === "REVIEW_NOT_ALLOWED") router.refresh();
      }
    });
  };

  return (
    <form onSubmit={submit} className="c-card flex flex-col gap-4 px-5 py-5" aria-labelledby={`${ids}-h`} noValidate>
      <h2 id={`${ids}-h`} className="text-lg font-semibold text-ink">
        {r.title}
      </h2>

      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">{r.rating}</legend>
        <div className="-mx-1.5 flex">
          {STARS.map((n) => (
            <label
              key={n}
              className="grid h-12 w-12 cursor-pointer place-items-center rounded-full text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-2px] has-[:focus-visible]:outline-ink"
            >
              <input
                type="radio"
                name={`${ids}-rating`}
                value={n}
                checked={rating === n}
                onChange={() => {
                  setRating(n);
                  if (error === r.pickStars) setError(null);
                }}
                className="sr-only"
                aria-label={r.star(n)}
              />
              <span className={`motion-safe:transition-transform motion-safe:duration-150 ${n <= rating ? "scale-100" : "scale-90"}`}>
                <StarIcon className={`h-8 w-8 ${n <= rating ? "text-ink" : "text-muted"}`} filled={n <= rating} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-body`} className="text-sm font-medium text-ink">
          {r.bodyLabel}
        </label>
        <textarea
          id={`${ids}-body`}
          className="c-field"
          style={{ minHeight: "6.5rem", padding: "0.75rem 1rem", resize: "none", lineHeight: 1.5 }}
          value={body}
          maxLength={props.maxLength}
          placeholder={r.bodyHint}
          onChange={(e) => setBody(e.target.value)}
          aria-describedby={left <= COUNTER_AT ? `${ids}-count` : undefined}
        />
        {left <= COUNTER_AT && (
          <p id={`${ids}-count`} className="text-right text-sm text-muted tabular-nums" aria-live="polite">
            {r.charsLeft(left)}
          </p>
        )}
      </div>

      <p className="text-sm leading-relaxed text-muted">{r.publicNote(props.author, props.barberName)}</p>

      {error && (
        <div ref={errorRef} tabIndex={-1} className="outline-none">
          <Notice role="alert">
            <p>{error}</p>
          </Notice>
        </div>
      )}

      <button type="submit" className="c-btn c-btn-primary press w-full" disabled={pending} aria-busy={pending}>
        {pending ? r.sending : r.send}
      </button>
    </form>
  );
}

/** Read-only stars: one image with a spoken label. */
function Stars({ value, label }: { value: number; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex gap-1 text-ink">
      {STARS.map((n) => (
        <StarIcon key={n} className={`h-6 w-6 ${n <= value ? "text-ink" : "text-muted"}`} filled={n <= value} />
      ))}
    </div>
  );
}
