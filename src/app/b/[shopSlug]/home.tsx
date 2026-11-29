import Image from "next/image";
import Link from "next/link";
import type { BookingEngine } from "@/server/booking-engine";
import { addDays, toLocal } from "@/server/booking-engine/time";
import { PhoneIcon } from "@/components/client-shell";
import { dictionaries, formatMoney, formatTime, type Dictionary, type Locale } from "@/lib/i18n/dictionaries";
import type { PublicReview } from "@/server/reviews";
import { ShopReviews } from "./reviews";
import { ShopFooter } from "./shop-footer";

type Catalog = NonNullable<Awaited<ReturnType<BookingEngine["getShopCatalog"]>>>;
type Shop = Catalog["shop"];
type Barber = Catalog["barbers"][number];
type Service = Catalog["services"][number];

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");
const stagger = (i: number) => ({ "--i": i }) as React.CSSProperties;

/**
 * The Client home, /b/<shopSlug> (PRD "Simplified flow", R4 to R7, R17), shaped like the
 * reference mockup (DESIGN.md, reversed 2026-11-27): one scroll, no bottom bar. A dark photo
 * hero with the Shop's name centered, the one primary button and a glass strip of the four
 * booking steps; then the Barbers as tall photo cards with their real next free time, the
 * haircuts as photo tiles, and a footer with where to find the Shop. A server component: no
 * client JS beyond the shell's nav. Only the hero enters (.c-in, once); the rest is still.
 *
 * Images: Storage URLs (1200-2400 px sources). next.config allows the Storage public path in
 * images.remotePatterns, so next/image resizes them (AVIF/WebP, srcset from sizes) and lazy-loads.
 */
export function ClientHome({ catalog, locale, now, reviews = [] }: { catalog: Catalog; locale: Locale; now: Date; reviews?: PublicReview[] }) {
  const t = dictionaries[locale];
  const { shop, services, barbers } = catalog;
  const bookHref = `/b/${shop.slug}/book`;
  const takingBookings = services.length > 0 && barbers.length > 0;

  return (
    <div className="flex flex-col pb-4">
      <Hero shop={shop} t={t} locale={locale} bookHref={takingBookings ? `${bookHref}?barber=any` : null} />

      {!takingBookings && (
        <div className="c-card mt-8 flex flex-col items-start gap-4 p-5">
          <p>{t.errors.SHOP_UNAVAILABLE}</p>
          {shop.phone && (
            <a href={telHref(shop.phone)} className={`c-btn c-btn-primary press ${focusRing}`}>
              <PhoneIcon />
              {t.callShop}
            </a>
          )}
        </div>
      )}

      {takingBookings && (
        <div className="c-home-wide">
          <section aria-labelledby="home-barbers" className="pt-10">
            <h2 id="home-barbers" className="c-home-h2">
              {t.home.barbersTitle}
            </h2>
            {/* Phones: a row that scrolls inside itself (the page never scrolls sideways), edge to
                edge. Desktop: up to three across, centered. */}
            <ul className="c-home-row c-home-barbers -mx-4 mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-1 pb-8 lg:mx-0 lg:overflow-visible lg:px-0">
              {barbers.map((b) => (
                <li key={b.id} className={`flex snap-start ${barbers.length === 1 ? "w-full" : "w-[15.5rem] shrink-0"} lg:w-auto`}>
                  <BarberCard barber={b} t={t} locale={locale} now={now} tz={shop.timezone} href={`${bookHref}?barber=${b.id}`} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="home-haircuts" className="pt-2">
            <h2 id="home-haircuts" className="c-home-h2">
              {t.home.haircutsTitle}
            </h2>
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {services.map((s) => (
                <li key={s.id} className="flex">
                  <HaircutTile service={s} t={t} locale={locale} href={`${bookHref}?service=${s.id}`} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <ShopReviews reviews={reviews} t={t} locale={locale} tz={shop.timezone} />

      <ShopFooter shop={shop} t={t} locale={locale} />
    </div>
  );
}

/** Full-bleed dark hero (under the glass bar): cover photo or a textured dark ground, logo, name, tagline, the one primary button, the four steps. */
function Hero({ shop, t, locale, bookHref }: { shop: Shop; t: Dictionary; locale: Locale; bookHref: string | null }) {
  const tagline = (locale === "es" ? shop.taglineEs : shop.taglineEn).trim() || t.home.taglineDefault;
  return (
    <div className={`c-home-hero relative mx-[calc(50%-50vw)] -mt-(--cbar-h) overflow-hidden ${shop.coverUrl ? "" : "c-home-hero-plain"}`}>
      {shop.coverUrl && (
        // Above the fold: fetched first.
        <Image src={shop.coverUrl} alt="" fill quality={85} sizes="100vw" loading="eager" fetchPriority="high" className="c-in-photo object-cover" />
      )}
      <div aria-hidden="true" className="c-home-hero-shade absolute inset-0" />
      <div className="relative mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-[calc(var(--cbar-h)+1.75rem)] pb-5 text-center lg:pt-[calc(var(--cbar-h)+3rem)] lg:pb-8">
        {shop.logoUrl && (
          <div className="c-in" style={stagger(1)}>
            <Logo shop={shop} alt={t.shopLogo(shop.name)} />
          </div>
        )}
        <h1 className={`c-in c-home-name ${shop.logoUrl ? "mt-4" : "mt-2"}`} style={stagger(2)}>
          {shop.name}
        </h1>
        <p className="c-in mt-3 max-w-[34ch] text-[1.1875rem] leading-snug font-semibold tracking-[-0.015em] text-pretty" style={stagger(3)}>
          {tagline}
        </p>
        <p className="c-in c-home-hero-dim mt-1.5 text-[0.9375rem]" style={stagger(3)}>
          {t.home.heroLine}
        </p>
        {bookHref && (
          <div className="c-in mt-6 flex w-full max-w-sm flex-col items-stretch gap-2" style={stagger(4)}>
            <Link href={bookHref} className={`c-btn c-btn-primary c-home-cta press w-full text-base! ${focusRing}`}>
              <span className="c-btn-label">
                <CalendarIcon />
                {t.home.bookCta}
                <ArrowRight />
              </span>
            </Link>
            <p className="c-home-hero-dim text-sm">{t.home.bookCtaHint}</p>
          </div>
        )}
        {bookHref && (
          <ol aria-label={t.home.stepsLabel} className="c-in c-home-steps mt-7 grid w-full grid-cols-4" style={stagger(5)}>
            {t.home.steps.map((label, i) => (
              <li key={label} className="flex flex-col items-center gap-1.5 px-1 py-3 sm:flex-row sm:justify-center sm:gap-2.5 sm:px-3 sm:text-left">
                <StepIcon step={i} />
                <span className="text-[0.75rem] leading-tight font-medium text-balance sm:text-[0.8125rem]">{label}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function BarberCard({ barber, t, locale, now, tz, href }: { barber: Barber; t: Dictionary; locale: Locale; now: Date; tz: string; href: string }) {
  const free = availability(barber.nextFreeAt, now, tz, locale, t);
  const specialties = barber.specialties.slice(0, 4);
  return (
    <article className="c-card c-home-barber flex w-full flex-col overflow-hidden">
      <div className="c-photo relative aspect-[5/4] rounded-none!">
        {barber.photoUrl ? (
          <Image src={barber.photoUrl} alt="" fill quality={85} sizes="(min-width: 1024px) 20rem, 15.5rem" className="object-cover" />
        ) : (
          <span aria-hidden="true" className="c-home-initials absolute inset-0 grid place-items-center text-4xl font-semibold tracking-[-0.03em]">
            {initials(barber.displayName)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="text-center text-[1.1875rem] leading-tight font-semibold tracking-[-0.02em] text-balance">{barber.displayName}</h3>
        {specialties.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            <span className="c-home-pill">
              <ScissorsIcon className="h-3.5 w-3.5" />
              {t.specialties}
            </span>
            <ul className="c-home-list flex flex-col gap-1 text-sm leading-snug text-muted">
              {specialties.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        <p className={`mt-auto flex items-center gap-2 text-sm ${free.state === "today" ? "font-medium text-ink" : "text-muted"}`}>
          <span aria-hidden="true" className="c-home-dot" data-state={free.state} />
          {free.text}
        </p>
        <Link href={href} className={`c-btn c-btn-primary press w-full min-h-12! text-[0.9375rem]! ${focusRing}`}>
          <span className="c-btn-label">
            <CalendarIcon />
            {t.bookWith(barber.displayName)}
          </span>
        </Link>
      </div>
    </article>
  );
}

/** A haircut: photo (or its name on a quiet fill) with a label bar along the bottom. The name comes first, so the link reads as the haircut. */
function HaircutTile({ service: s, t, locale, href }: { service: Service; t: Dictionary; locale: Locale; href: string }) {
  const name = locale === "es" ? s.nameEs : s.nameEn;
  return (
    <Link href={href} className={`c-card c-home-cut lift press relative flex aspect-[4/5] w-full flex-col justify-end overflow-hidden ${focusRing}`}>
      {s.photoUrl ? (
        <span className="c-photo absolute inset-0 rounded-none!">
          <Image src={s.photoUrl} alt="" fill quality={85} sizes="(min-width: 1024px) 15rem, (min-width: 640px) 33vw, 50vw" className="object-cover" />
        </span>
      ) : (
        <span aria-hidden="true" className="c-home-tile absolute inset-0" />
      )}
      {!s.photoUrl && (
        <span className="relative flex flex-1 items-center justify-center p-3 text-center text-lg leading-tight font-semibold tracking-[-0.02em] text-balance">
          <span className="line-clamp-3">{name}</span>
        </span>
      )}
      <span className="c-home-cut-bar relative flex flex-col gap-0.5 px-3 py-2.5">
        {s.photoUrl && <span className="line-clamp-2 text-[0.9375rem] leading-tight font-semibold">{name}</span>}
        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[0.8125rem] tabular-nums">
          {s.pricesVary && <span className="c-home-cut-dim">{t.from}</span>}
          <span className="font-semibold">{formatMoney(s.fromPriceCents)}</span>
          {s.specialEndsAt && (
            <s className="c-home-cut-dim">
              <span className="sr-only">{t.home.regularPrice} </span>
              {formatMoney(s.regularPriceCents)}
            </s>
          )}
          <span className="c-home-cut-dim" aria-hidden="true">
            ·
          </span>
          <span className="c-home-cut-dim">
            {s.durationMin} {t.min}
          </span>
        </span>
      </span>
    </Link>
  );
}

type Free = { text: string; state: "today" | "later" | "none" };

/**
 * "Available today", "Next: Tomorrow 10:00 AM", "Next: Fri 9:30 AM" (within a week) or with the
 * date further out, in the Shop's time zone. Null (nothing in 14 days) says so plainly.
 */
function availability(iso: string | null, now: Date, tz: string, locale: Locale, t: Dictionary): Free {
  if (!iso) return { text: t.home.noOpenings, state: "none" };
  const at = new Date(iso);
  const today = toLocal(now, tz).date;
  const day = toLocal(at, tz).date;
  if (day === today) return { text: t.home.availableToday, state: "today" };
  const time = formatTime(at, tz, locale);
  if (day === addDays(today, 1)) return { text: t.home.nextFree(`${t.home.tomorrow} ${time}`), state: "later" };
  const thisWeek = [2, 3, 4, 5, 6].some((n) => addDays(today, n) === day);
  const dayLabel = at.toLocaleDateString(intl(locale), thisWeek ? { timeZone: tz, weekday: "short" } : { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
  return { text: t.home.nextFree(`${dayLabel} ${time}`), state: "later" };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

function Logo({ shop, alt }: { shop: Shop; alt: string }) {
  return (
    <span className="c-home-logo relative block size-20 overflow-hidden rounded-full lg:size-24">
      <Image src={shop.logoUrl!} alt={alt} fill sizes="6rem" className="object-cover" />
    </span>
  );
}

const svgProps = {
  "aria-hidden": true,
  focusable: false,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function ArrowRight() {
  return (
    <svg {...svgProps} className="h-[1.125rem] w-[1.125rem]">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
function CalendarIcon({ className = "h-[1.125rem] w-[1.125rem] shrink-0" }: { className?: string }) {
  return (
    <svg {...svgProps} className={className}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}
function ScissorsIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg {...svgProps} className={className}>
      <circle cx="6.5" cy="6.5" r="2.75" />
      <circle cx="6.5" cy="17.5" r="2.75" />
      <path d="M8.6 8.4 20 18M8.6 15.6 20 6" />
    </svg>
  );
}
function UserCheckIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <circle cx="10" cy="8" r="3.75" />
      <path d="M3.5 20c.6-3.4 3.2-5.5 6.5-5.5 1.4 0 2.6.3 3.6.9M15.5 18l2 2 3.5-4" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
function CheckCircleIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.25 2.25 2.25 4.75-5" />
    </svg>
  );
}
function StepIcon({ step }: { step: number }) {
  return (
    <span className="c-home-step-icon grid size-8 shrink-0 place-items-center">
      {step === 0 ? <UserCheckIcon /> : step === 1 ? <ScissorsIcon /> : step === 2 ? <ClockIcon /> : <CheckCircleIcon />}
    </span>
  );
}
