import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { formatMoney, formatTime } from "@/lib/i18n/dictionaries";
import type { BookingEngine } from "@/server/booking-engine";
import { addDays, toLocal } from "@/server/booking-engine/time";
import { bookingEngine } from "@/server/engine";
import { landingText as t, type LandingDictionary } from "@/lib/i18n/landing";
import { Container, focusRing } from "./ui";
import { HaircutSlider } from "./haircut-slider";

type Catalog = NonNullable<Awaited<ReturnType<BookingEngine["getShopCatalog"]>>>;
type Barber = Catalog["barbers"][number];
type Service = Catalog["services"][number];
type Free = { text: string; state: "today" | "later" | "none" };

export const DEMO_SLUG = "demo-shop";

/**
 * The showcase right after the hero, composed like the reference Client home: a centered title
 * between two thin red rules, demo-shop's real Barbers as tall photo cards (photo or initials,
 * name, specialties, the real next free time, a red "Book with" capsule), then its haircuts as
 * photo tiles. Every card opens /b/demo-shop/book with that Barber or haircut already picked.
 *
 * Fast and mostly static: the read is cached for a few minutes ('use cache' + cacheLife), so it
 * joins the prerendered shell and refreshes in the background. "now" is the time of that read,
 * which is close enough for "Available today". No demo Shop (or a failed read): nothing renders.
 */
export async function Showcase() {
  "use cache";
  cacheLife("minutes");

  const now = new Date();
  let catalog: Catalog | null = null;
  try {
    catalog = await bookingEngine().getShopCatalog(DEMO_SLUG, now);
  } catch {
    catalog = null;
  }
  if (!catalog || catalog.barbers.length === 0 || catalog.services.length === 0) return null;

  const { shop, barbers, services } = catalog;
  const s = t.showcase;
  const bookHref = `/b/${shop.slug}/book`;

  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-20 py-[calc(40px+6vh)]">
      <Container>
        <div className="mx-auto max-w-2xl text-center" data-reveal>
          <h2 id="demo-title" className="lx-h2">
            {s.title}
          </h2>
          <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{s.body(shop.name)}</p>
        </div>

        <h3 className="lx-h3 mt-12">{s.barbersTitle(shop.name)}</h3>
        {/* Phones: a row that scrolls inside itself (the page never scrolls sideways). Desktop: three across. */}
        <ul className="lx-row -mx-6 mt-5 flex snap-x snap-mandatory scroll-px-6 gap-4 overflow-x-auto px-6 pt-1 pb-10 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
          {barbers.map((b) => (
            <li key={b.id} className="flex w-[15.5rem] shrink-0 snap-start lg:w-auto">
              <BarberCard barber={b} t={t} free={availability(b.nextFreeAt, now, shop.timezone, s)} href={`${bookHref}?barber=${b.id}`} />
            </li>
          ))}
        </ul>

        <HaircutSlider title={s.haircutsTitle} prevLabel={s.haircutsPrev} nextLabel={s.haircutsNext}>
          {services.map((svc) => (
            <li key={svc.id} className="flex w-[10.5rem] shrink-0 snap-start sm:w-[12rem] lg:w-[calc((100%-4rem)/5)]">
              <HaircutTile service={svc} t={t} href={`${bookHref}?service=${svc.id}`} />
            </li>
          ))}
        </HaircutSlider>
      </Container>
    </section>
  );
}

function BarberCard({ barber, t, free, href }: { barber: Barber; t: LandingDictionary; free: Free; href: string }) {
  const specialties = barber.specialties.slice(0, 4);
  return (
    <article className="lx-card flex w-full flex-col overflow-hidden">
      <div className="lx-photo relative aspect-[4/5]">
        {barber.photoUrl ? (
          <Image src={barber.photoUrl} alt="" fill quality={85} sizes="(min-width: 1024px) 20rem, 15.5rem" className="object-cover" />
        ) : (
          <span aria-hidden="true" className="lx-initials absolute inset-0 grid place-items-center text-4xl font-semibold tracking-[-0.03em]">
            {initials(barber.displayName)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h4 className="text-center text-[1.1875rem] font-semibold leading-tight tracking-[-0.02em] text-foreground">{barber.displayName}</h4>
        {specialties.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            <span className="lx-pill">
              <ScissorsIcon />
              {t.showcase.specialties}
            </span>
            <ul className="lx-list flex flex-col gap-1 text-sm leading-snug text-muted-foreground">
              {specialties.map((sp) => (
                <li key={sp}>{sp}</li>
              ))}
            </ul>
          </div>
        )}
        <p className={`mt-auto flex items-center gap-2 text-sm ${free.state === "today" ? "font-medium text-foreground" : "text-muted-foreground"}`}>
          <span aria-hidden="true" className="lx-dot" data-state={free.state} />
          {free.text}
        </p>
        <Link href={href} className={`lx-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-[0.9375rem] font-semibold text-white ${focusRing}`}>
          <CalendarIcon />
          {t.showcase.bookWith(barber.displayName)}
        </Link>
      </div>
    </article>
  );
}

/** A haircut: photo with a glass label bar along the bottom. The name comes first, so the link reads as the haircut. */
function HaircutTile({ service: s, t, href }: { service: Service; t: LandingDictionary; href: string }) {
  return (
    <Link href={href} className={`lx-card lx-cut relative flex aspect-[4/5] w-full flex-col justify-end overflow-hidden ${focusRing}`}>
      {s.photoUrl ? (
        <span className="lx-photo absolute inset-0">
          <Image src={s.photoUrl} alt="" fill quality={85} sizes="(min-width: 640px) 12rem, 10.5rem" draggable={false} className="lx-cut-img object-cover" />
        </span>
      ) : (
        <span aria-hidden="true" className="lx-initials absolute inset-0" />
      )}
      <span className="lx-cut-bar relative flex flex-col gap-0.5 px-3 py-2.5">
        <span className="line-clamp-2 text-[0.9375rem] font-semibold leading-tight">{s.nameEn}</span>
        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[0.8125rem] tabular-nums">
          {s.pricesVary && <span className="lx-dim">{t.showcase.from}</span>}
          <span className="font-semibold">{formatMoney(s.fromPriceCents)}</span>
          {s.specialEndsAt && (
            <s className="lx-dim">
              <span className="sr-only">{t.showcase.regularPrice} </span>
              {formatMoney(s.regularPriceCents)}
            </s>
          )}
          <span className="lx-dim" aria-hidden="true">
            ·
          </span>
          <span className="lx-dim">
            {s.durationMin} {t.showcase.min}
          </span>
        </span>
      </span>
    </Link>
  );
}

/** "Available today", "Next: Tomorrow 10:00 AM", "Next: Fri 9:30 AM" (this week) or with the date, in the Shop's time zone. */
function availability(iso: string | null, now: Date, tz: string, s: LandingDictionary["showcase"]): Free {
  if (!iso) return { text: s.noOpenings, state: "none" };
  const at = new Date(iso);
  const today = toLocal(now, tz).date;
  const day = toLocal(at, tz).date;
  if (day === today) return { text: s.availableToday, state: "today" };
  const time = formatTime(at, tz, "en");
  if (day === addDays(today, 1)) return { text: s.nextFree(`${s.tomorrow} ${time}`), state: "later" };
  const thisWeek = [2, 3, 4, 5, 6].some((n) => addDays(today, n) === day);
  const dayLabel = at.toLocaleDateString("en-US", thisWeek ? { timeZone: tz, weekday: "short" } : { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
  return { text: s.nextFree(`${dayLabel} ${time}`), state: "later" };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

const svg = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function CalendarIcon() {
  return (
    <svg {...svg} className="h-[1.125rem] w-[1.125rem] shrink-0">
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function ScissorsIcon() {
  return (
    <svg {...svg} className="h-3.5 w-3.5">
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.1 8.1 20 20M8.1 15.9 20 4" />
    </svg>
  );
}
