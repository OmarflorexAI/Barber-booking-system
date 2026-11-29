import { cacheLife } from "next/cache";
import Image from "next/image";
import { landingText as t } from "@/lib/i18n/landing";
import { bookingEngine, reviews } from "@/server/engine";
import { DEMO_SLUG } from "./showcase";
import { Container } from "./ui";

type Review = Awaited<ReturnType<ReturnType<typeof reviews>["listShopReviews"]>>[number];

const MIN_REVIEWS = 3;
/** A track needs at least this many cards per copy so the loop never shows a gap on wide screens. */
const MIN_PER_COPY = 6;

/**
 * Real reviews from demo-shop, right above the footer: two rows drifting in opposite directions
 * (CSS transform only; pauses on hover or focus; with reduced motion it becomes one static row
 * you can scroll sideways). Fewer than three reviews, or a failed read: nothing renders, so a
 * sales page never shows an empty state. Cached for a few minutes like the showcase.
 */
export async function Reviews() {
  "use cache";
  cacheLife("minutes");

  let shopName = "";
  let list: Review[] = [];
  try {
    const catalog = await bookingEngine().getShopCatalog(DEMO_SLUG, new Date());
    if (!catalog) return null;
    shopName = catalog.shop.name;
    list = await reviews().listShopReviews({ shopId: catalog.shop.id, limit: 24 });
  } catch {
    return null;
  }
  if (list.length < MIN_REVIEWS) return null;

  const s = t.reviews;
  const copies = Math.max(1, Math.ceil(MIN_PER_COPY / list.length));
  const second = [...list].reverse();

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-20 py-[calc(40px+6vh)]">
      <Container>
        <div className="mx-auto max-w-2xl text-center" data-reveal>
          <h2 id="reviews-title" className="lx-h2">
            {s.title(shopName)}
          </h2>
          <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{s.note}</p>
        </div>
      </Container>
      <div className="lx-rv mt-10 flex flex-col gap-4">
        <Row list={list} copies={copies} />
        <Row list={second} copies={copies} reverse hidden />
      </div>
    </section>
  );
}

/** One marquee row: the track holds two identical groups, and it slides by exactly one group. */
function Row({ list, copies, reverse, hidden }: { list: Review[]; copies: number; reverse?: boolean; hidden?: boolean }) {
  const group = (copy: number, fake: boolean) => (
    <ul key={copy} className="flex shrink-0 gap-4 pr-4" aria-hidden={fake || undefined}>
      {Array.from({ length: copies }, (_, c) =>
        list.map((r) => <Card key={`${c}-${r.id}`} r={r} />),
      )}
    </ul>
  );
  return (
    <div
      className={`lx-rv-view ${reverse ? "lx-rv-reverse" : ""}`}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? undefined : 0}
      role={hidden ? undefined : "region"}
      aria-label={hidden ? undefined : t.reviews.rowLabel}
    >
      <div className="lx-rv-track" style={{ ["--duration" as string]: `${Math.max(40, list.length * copies * 7)}s` }}>
        {group(0, false)}
        <span className="lx-rv-dup flex">{group(1, true)}</span>
      </div>
    </div>
  );
}

function Card({ r }: { r: Review }) {
  const name = r.authorName?.trim() || t.reviews.anonymous;
  return (
    <li className="lx-card flex w-64 shrink-0 flex-col gap-3 p-4 sm:w-72">
      <div className="flex items-center gap-1" role="img" aria-label={t.reviews.rated(r.rating)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} on={n <= r.rating} />
        ))}
      </div>
      <p className="line-clamp-3 text-sm leading-relaxed text-foreground">{r.body}</p>
      <div className="mt-auto flex items-center gap-2.5">
        <span className="lx-initials relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-full text-[0.7rem] font-medium">
          {r.barberPhotoUrl ? (
            <Image src={r.barberPhotoUrl} alt="" width={32} height={32} className="size-8 object-cover" />
          ) : (
            <span aria-hidden>{initials(r.barberName)}</span>
          )}
        </span>
        <div className="min-w-0 text-left">
          <p className="truncate text-sm font-medium leading-tight">{name}</p>
          <p className="truncate text-xs leading-tight text-muted-foreground">
            {t.reviews.with(r.barberName, r.serviceName.en)}
          </p>
        </div>
      </div>
    </li>
  );
}

function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden className={on ? "text-foreground" : "text-border"}>
      <path
        d="M10 1.8l2.4 5.2 5.7.6-4.2 3.9 1.2 5.6L10 14.2l-5.1 2.9 1.2-5.6L1.9 7.6l5.7-.6z"
        fill="currentColor"
      />
    </svg>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}
