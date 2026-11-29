import Image from "next/image";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import type { PublicReview } from "@/server/reviews";
import { Container } from "@/app/_landing/ui";

/** What a card shows. Real reviews and the sample ones both become this. */
type CardData = { id: string; name: string; sub: string; rating: number; body: string; photoUrl: string | null };

const MIN_REVIEWS = 3;
/** A track needs at least this many cards per copy so the loop never shows a gap on wide screens. */
const MIN_PER_COPY = 6;

/**
 * The shop's reviews as the landing's marquee: two rows drifting in opposite directions (CSS
 * transform only; pauses on hover or focus; static and scrollable under reduced motion).
 * Fewer than three real reviews: clearly labeled sample reviews instead, so nobody reads them as
 * real. The samples name no Barber or haircut, since they are not about this shop.
 */
export function ShopReviews({ reviews, t, locale }: { reviews: PublicReview[]; t: Dictionary; locale: Locale }) {
  const s = t.site;
  const isSample = reviews.length < MIN_REVIEWS;
  const list: CardData[] = isSample
    ? s.sampleReviews.map((r, i) => ({ id: `sample-${i}`, name: r.name, sub: s.sampleSub, rating: r.rating, body: r.body, photoUrl: null }))
    : reviews.map((r) => ({
        id: r.id,
        name: r.authorName?.trim() || t.home.reviewClient,
        sub: t.home.reviewWith(r.barberName, r.serviceName[locale] || r.serviceName.en),
        rating: r.rating,
        body: r.body,
        photoUrl: r.barberPhotoUrl,
      }));

  const half = Math.ceil(list.length / 2);
  const first = isSample ? list.slice(0, half) : list;
  const second = isSample ? list.slice(half) : [...list].reverse();
  const copies = Math.max(1, Math.ceil(MIN_PER_COPY / Math.min(first.length, second.length || first.length)));

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-4 py-[calc(40px+6vh)]">
      <Container>
        <div className="mx-auto max-w-2xl text-center">
          {isSample && <p className="lx-rv-badge mx-auto mb-4 w-fit rounded-full px-3 py-1 text-xs font-medium">{s.sampleBadge}</p>}
          <h2 id="reviews-title" className="lx-h2">
            {t.home.reviewsTitle}
          </h2>
          {isSample && <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{s.sampleNote}</p>}
        </div>
      </Container>
      <div className="lx-rv mt-10 flex flex-col gap-4">
        <Row list={first} copies={copies} t={t} />
        <Row list={second.length ? second : first} copies={copies} t={t} reverse hidden={!isSample} />
      </div>
    </section>
  );
}

/** One marquee row: the track holds two identical groups, and it slides by exactly one group. */
function Row({ list, copies, reverse, hidden, t }: { list: CardData[]; copies: number; reverse?: boolean; hidden?: boolean; t: Dictionary }) {
  const group = (copy: number, fake: boolean) => (
    <ul key={copy} className="flex shrink-0 gap-4 pr-4" aria-hidden={fake || undefined}>
      {Array.from({ length: copies }, (_, c) => list.map((r) => <Card key={`${c}-${r.id}`} r={r} t={t} />))}
    </ul>
  );
  return (
    <div
      className={`lx-rv-view ${reverse ? "lx-rv-reverse" : ""}`}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? undefined : 0}
      role={hidden ? undefined : "region"}
      aria-label={hidden ? undefined : t.home.reviewsRegion}
    >
      <div className="lx-rv-track" style={{ ["--duration" as string]: `${Math.max(40, list.length * copies * 7)}s` }}>
        {group(0, false)}
        <span className="lx-rv-dup flex">{group(1, true)}</span>
      </div>
    </div>
  );
}

function Card({ r, t }: { r: CardData; t: Dictionary }) {
  return (
    <li className="lx-card flex w-64 shrink-0 flex-col gap-3 p-4 sm:w-72">
      <div className="flex items-center gap-2.5">
        <span className="lx-initials relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-full text-[0.7rem] font-medium">
          {r.photoUrl ? <Image src={r.photoUrl} alt="" width={32} height={32} className="size-8 object-cover" /> : <span aria-hidden>{initials(r.name)}</span>}
        </span>
        <div className="min-w-0 text-left">
          <p className="truncate text-sm font-medium leading-tight">{r.name}</p>
          <p className="truncate text-xs leading-tight text-muted-foreground">{r.sub}</p>
        </div>
      </div>
      <div className="flex items-center gap-1" role="img" aria-label={t.home.reviewStars(r.rating)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <svg key={n} viewBox="0 0 20 20" width="14" height="14" aria-hidden className={n <= r.rating ? "text-foreground" : "text-border"}>
            <path d="M10 1.8l2.4 5.2 5.7.6-4.2 3.9 1.2 5.6L10 14.2l-5.1 2.9 1.2-5.6L1.9 7.6l5.7-.6z" fill="currentColor" />
          </svg>
        ))}
      </div>
      <p className="line-clamp-3 text-sm leading-relaxed text-foreground">{r.body}</p>
    </li>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}
