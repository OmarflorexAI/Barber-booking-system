import Image from "next/image";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import type { PublicReview } from "@/server/reviews";

/**
 * A Shop's real reviews on its Client home, just above the footer. Server component, CSS only.
 * Four or more reviews scroll as a slow marquee (the list is rendered twice, the copy aria-hidden,
 * and the track slides by exactly one copy, so the loop has no seam); it pauses on hover, focus
 * and touch. Fewer than four, or reduced motion, show a plain scroll-snap row (.c-reviews-static).
 * Renders nothing without reviews. Stars use the ink color, never barber red.
 */
const MARQUEE_MIN = 4;
const AVERAGE_MIN = 5;
const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");

export function ShopReviews({ reviews, t, locale, tz }: { reviews: PublicReview[]; t: Dictionary; locale: Locale; tz: string }) {
  if (reviews.length === 0) return null;
  const moving = reviews.length >= MARQUEE_MIN;
  const average = reviews.length >= AVERAGE_MIN ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : null;
  const month = new Intl.DateTimeFormat(intl(locale), { month: "short", year: "numeric", timeZone: tz });
  const avgText = average === null ? "" : new Intl.NumberFormat(intl(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(average);

  const cards = (hidden: boolean) =>
    reviews.map((r) => (
      <li key={`${hidden ? "copy-" : ""}${r.id}`} aria-hidden={hidden || undefined} className="c-review-item">
        <ReviewCard review={r} t={t} locale={locale} when={month.format(r.createdAt)} />
      </li>
    ));

  return (
    <section aria-labelledby="home-reviews" className="c-home-wide pt-10">
      <h2 id="home-reviews" className="c-home-h2">
        {t.home.reviewsTitle}
      </h2>
      {average !== null && (
        <p className="mt-3 text-center text-sm text-muted tabular-nums">{t.home.reviewsAverage(avgText, reviews.length)}</p>
      )}
      <div
        className={`c-reviews -mx-4 mt-5 lg:mx-0 ${moving ? "" : "c-reviews-static"}`}
        style={{ "--n": reviews.length } as React.CSSProperties}
        {...(moving ? { tabIndex: 0, role: "region", "aria-label": t.home.reviewsRegion } : {})}
      >
        <ul className="c-reviews-track">
          {cards(false)}
          {moving && cards(true)}
        </ul>
      </div>
    </section>
  );
}

function ReviewCard({ review: r, t, locale, when }: { review: PublicReview; t: Dictionary; locale: Locale; when: string }) {
  const service = locale === "es" ? r.serviceName.es : r.serviceName.en;
  const author = r.authorName ?? t.home.reviewClient;
  return (
    <article className="c-card c-review flex h-full flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <span className="c-photo relative size-11 shrink-0 rounded-full">
          {r.barberPhotoUrl ? (
            <Image src={r.barberPhotoUrl} alt="" fill sizes="44px" quality={80} className="object-cover" />
          ) : (
            <span aria-hidden="true" className="c-home-initials flex size-full items-center justify-center text-sm font-semibold">
              {initials(r.barberName)}
            </span>
          )}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[0.9375rem] leading-tight font-semibold">{author}</p>
          <p className="mt-1 flex items-center gap-2 text-xs text-muted">
            <Stars rating={r.rating} label={t.home.reviewStars(r.rating)} />
            <span className="tabular-nums">{when}</span>
          </p>
        </div>
      </div>
      <p className="line-clamp-3 text-[0.9375rem] leading-relaxed text-pretty">{r.body}</p>
      <p className="mt-auto truncate text-xs text-muted">{t.home.reviewWith(r.barberName, service)}</p>
    </article>
  );
}

function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex gap-px text-ink">
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" style={{ opacity: i <= rating ? 1 : 0.22 }}>
          <path fill="currentColor" d="m12 2.8 2.84 5.76 6.36.92-4.6 4.48 1.08 6.34L12 17.3l-5.68 2.99 1.08-6.34-4.6-4.48 6.36-.92L12 2.8Z" />
        </svg>
      ))}
    </span>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "")).toUpperCase();
}
