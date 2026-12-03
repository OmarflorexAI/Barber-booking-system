import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import {
  dictionaries,
  formatMoney,
  formatTime,
  type Dictionary,
  type Locale,
} from "@/lib/i18n/dictionaries";
import type { BookingEngine } from "@/server/booking-engine";
import { addDays, toLocal } from "@/server/booking-engine/time";
import type { PublicReview } from "@/server/reviews";
import { CutsRow } from "./cuts-row";
import { LiveDot } from "./live-dot";
import { ShopReviews } from "./reviews";
import { SiteFooter } from "./site-footer";
import { todayWeekday, windowText, type WeekHours } from "./site-lib";
import { Container, focusRing, SectionHead } from "./site-ui";
import { StickyBook } from "./sticky-book";
import { Visit } from "./visit";

type Catalog = NonNullable<
  Awaited<ReturnType<BookingEngine["getShopCatalog"]>>
>;
type Barber = Catalog["barbers"][number];
type Service = Catalog["services"][number];

const DEFAULT_COVER = "/landing/photos/hero-shop.webp";
const HERO_ID = "shop-hero";
const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * The shop's site, /b/<shopSlug>: the template every shop shares, in the landing's near-black
 * language. Order: hero, barbers, haircut menu, visit, reviews, footer. No navbar and no login
 * link; the only chrome is the EN/ES switch over the hero and, on phones, a Book bar once the
 * hero is gone. The shop's accent color paints the Book buttons (.sh-btn) and nothing else.
 *
 * The hero is composed like a poster: the photo carries the top, the name, tagline, Book button
 * and three plain facts (next free time, today's hours, the address) sit on the lower edge, where
 * the veil is darkest. Every section below opens with a left-aligned heading (SectionHead) on one
 * spacing rhythm (.sh-section).
 */
export function ClientHome({
  catalog,
  locale,
  now,
  reviews,
  week,
}: {
  catalog: Catalog;
  locale: Locale;
  now: Date;
  reviews: PublicReview[];
  week: WeekHours;
}) {
  const { shop, barbers, services } = catalog;
  const t = dictionaries[locale];
  const s = t.site;
  const bookHref = `/b/${shop.slug}/book`;
  const canBook = services.length > 0 && barbers.length > 0;
  const today = todayWeekday(now, shop.timezone);
  const todayHours = week.some(Boolean) ? (week[today] ?? null) : undefined;
  const soonest =
    barbers
      .map((b) => b.nextFreeAt)
      .filter((x): x is string => !!x)
      .sort()[0] ?? null;
  const tagline =
    (locale === "es" ? shop.taglineEs : shop.taglineEn)?.trim() ||
    (locale === "es" ? shop.taglineEn : shop.taglineEs)?.trim() ||
    t.home.taglineDefault;

  return (
    <>
      <main className="flex flex-1 flex-col">
        <section
          id={HERO_ID}
          aria-labelledby="shop-title"
          className="relative isolate flex min-h-[92svh] flex-col overflow-hidden bg-black md:min-h-[88vh]"
        >
          <Image
            src={shop.coverUrl ?? DEFAULT_COVER}
            alt=""
            fill
            quality={85}
            sizes="100vw"
            loading="eager"
            fetchPriority="high"
            className="sh-hero-img -z-20 object-cover object-center"
          />
          <div aria-hidden className="sh-hero-veil absolute inset-x-0 top-0 -bottom-px -z-10" />
          <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 sm:right-6">
            <LanguageToggle
              locale={locale}
              label={t.otherLang}
              className="sh-lang"
            />
          </div>
          <Container className="flex flex-1 flex-col justify-end pt-28 pb-10 sm:pb-14 md:pb-20">
            {shop.logoUrl && (
              <Image
                src={shop.logoUrl}
                alt={t.shopLogo(shop.name)}
                width={64}
                height={64}
                className="hero-rise mb-6 size-16 rounded-2xl bg-black/40 object-contain p-1"
              />
            )}
            <h1 id="shop-title" className="sh-display hero-rise">
              {shop.name}
            </h1>
            <p
              className="hero-rise mt-4 max-w-[34ch] text-lg leading-snug text-pretty text-white/85 sm:text-xl"
              style={delay(80)}
            >
              {tagline}
            </p>
            {canBook ? (
              <Link
                href={`${bookHref}?barber=any`}
                className="sh-btn hero-rise mt-8 inline-flex min-h-14 w-full items-center justify-center rounded-full px-10 text-base font-semibold sm:w-auto sm:self-start"
                style={delay(160)}
              >
                {s.bookNow}
              </Link>
            ) : (
              <div
                className="hero-rise mt-8 flex flex-col items-start gap-4"
                style={delay(160)}
              >
                <p className="max-w-sm text-base text-pretty text-white">
                  {t.errors.SHOP_UNAVAILABLE}
                </p>
                {shop.phone && (
                  <a
                    href={`tel:${shop.phone}`}
                    className={`sh-btn inline-flex min-h-14 items-center justify-center rounded-full px-8 text-base font-semibold ${focusRing}`}
                  >
                    {t.callShop}
                  </a>
                )}
              </div>
            )}
            {(soonest && canBook) || todayHours !== undefined || shop.address ? (
              <ul
                className="hero-rise sh-facts mt-7 flex flex-col gap-2.5 text-[0.9375rem] text-white/80 tabular-nums sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6"
                style={delay(240)}
              >
                {soonest && canBook && (
                  <li className="flex items-center gap-2.5 font-medium text-white">
                    <LiveDot />
                    {s.nextOpening(when(soonest, now, shop.timezone, locale, t))}
                  </li>
                )}
                {todayHours !== undefined && (
                  <li className="flex items-center gap-2.5">
                    <ClockGlyph />
                    {todayHours ? s.hoursToday(windowText(todayHours, s.closed)) : s.closedToday}
                  </li>
                )}
                {shop.address && (
                  <li className="flex min-w-0 items-center gap-2.5">
                    <PinGlyph />
                    <span className="truncate">{shop.address}</span>
                  </li>
                )}
              </ul>
            ) : null}
          </Container>
        </section>

        {canBook && (
          <>
            <section
              id="barbers"
              aria-labelledby="barbers-title"
              className="sh-section scroll-mt-4"
            >
              <Container>
                <SectionHead id="barbers-title" title={t.home.barbersTitle} lede={s.barbersLede} />
                {/* Phones: a row that scrolls inside itself (the page never scrolls sideways). Desktop: three across. */}
                <ul className="lx-row -mx-4 mt-8 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-1 pb-6 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-1">
                  {barbers.map((b) => (
                    <li
                      key={b.id}
                      className="flex w-[16.5rem] shrink-0 snap-start lg:w-auto"
                    >
                      <BarberCard
                        barber={b}
                        t={t}
                        locale={locale}
                        now={now}
                        tz={shop.timezone}
                        href={`${bookHref}?barber=${b.id}`}
                      />
                    </li>
                  ))}
                </ul>
              </Container>
            </section>

            <section
              id="haircuts"
              aria-labelledby="haircuts-title"
              className="sh-section sh-section-tight scroll-mt-4"
            >
              <Container>
                <CutsRow
                  head={<SectionHead id="haircuts-title" title={t.home.haircutsTitle} lede={s.haircutsLede} />}
                  label={t.home.haircutsTitle}
                  prevLabel={s.haircutsPrev}
                  nextLabel={s.haircutsNext}
                >
                  {services.map((svc) => (
                    <li
                      key={svc.id}
                      className="flex w-[11.5rem] shrink-0 snap-start sm:w-[13rem] lg:w-[calc((100%-4rem)/5)]"
                    >
                      <HaircutTile
                        service={svc}
                        t={t}
                        locale={locale}
                        tz={shop.timezone}
                        href={`${bookHref}?service=${svc.id}`}
                      />
                    </li>
                  ))}
                </CutsRow>
              </Container>
            </section>
          </>
        )}

        <Visit shop={shop} week={week} today={today} t={t} locale={locale} />
        <ShopReviews reviews={reviews} t={t} locale={locale} />
      </main>
      <SiteFooter
        shop={shop}
        bookHref={bookHref}
        canBook={canBook}
        t={t}
      />
      {canBook && (
        <StickyBook
          href={`${bookHref}?barber=any`}
          label={s.bookNow}
          heroId={HERO_ID}
          footerId="site-footer"
        />
      )}
    </>
  );
}

/** A Barber: the photo, the name, specialties on one quiet line, when they're next free, and Book. */
function BarberCard({
  barber,
  t,
  locale,
  now,
  tz,
  href,
}: {
  barber: Barber;
  t: Dictionary;
  locale: Locale;
  now: Date;
  tz: string;
  href: string;
}) {
  const specialties = barber.specialties.slice(0, 4);
  const free = availability(barber.nextFreeAt, now, tz, locale, t);
  return (
    <article className="lx-card sh-card flex w-full flex-col overflow-hidden">
      <div className="lx-photo relative aspect-[4/5] overflow-hidden">
        {barber.photoUrl ? (
          <Image
            src={barber.photoUrl}
            alt=""
            fill
            quality={85}
            sizes="(min-width: 1024px) 22rem, 16.5rem"
            className="sh-zoom object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="lx-initials absolute inset-0 grid place-items-center text-5xl font-semibold tracking-[-0.03em]"
          >
            {initials(barber.displayName)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-[1.3125rem] leading-tight font-semibold tracking-[-0.02em] text-foreground">
          {barber.displayName}
        </h3>
        {specialties.length > 0 && (
          <p className="mt-1.5 text-[0.9375rem] leading-snug text-muted-foreground">
            <span className="sr-only">{t.specialties}: </span>
            {specialties.join(" · ")}
          </p>
        )}
        <p
          className={`mt-4 mb-5 flex items-center gap-2 text-sm tabular-nums ${free.state === "today" ? "font-medium text-foreground" : "text-muted-foreground"}`}
        >
          <span aria-hidden="true" className="lx-dot" data-state={free.state} />
          {free.text}
        </p>
        <Link
          href={href}
          className="sh-btn mt-auto flex min-h-12 w-full items-center justify-center rounded-full px-5 text-[0.9375rem] font-semibold"
        >
          {t.bookWith(barber.displayName)}
        </Link>
      </div>
    </article>
  );
}

/**
 * A haircut on the menu: the photo, then the name and the price set under it on the card itself
 * (not over the picture), so they read at full contrast. Name first so the link reads as the cut.
 */
function HaircutTile({
  service: s,
  t,
  locale,
  tz,
  href,
}: {
  service: Service;
  t: Dictionary;
  locale: Locale;
  tz: string;
  href: string;
}) {
  const name = (locale === "es" ? s.nameEs : s.nameEn) || s.nameEn;
  return (
    <Link
      href={href}
      className={`lx-card lx-cut sh-card flex w-full flex-col overflow-hidden ${focusRing}`}
    >
      <span className="lx-photo relative block aspect-square overflow-hidden">
        {s.photoUrl ? (
          <Image
            src={s.photoUrl}
            alt=""
            fill
            quality={85}
            sizes="(min-width: 1024px) 13rem, (min-width: 640px) 13rem, 11.5rem"
            draggable={false}
            className="lx-cut-img object-cover"
          />
        ) : (
          <span aria-hidden="true" className="lx-initials absolute inset-0" />
        )}
      </span>
      <span className="flex flex-1 flex-col gap-2 px-4 pt-3.5 pb-4">
        <span className="line-clamp-2 text-base leading-snug font-semibold tracking-[-0.01em] text-foreground">
          {name}
        </span>
        <span className="mt-auto flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <span className="text-[1.0625rem] font-semibold text-foreground">
            {s.pricesVary && (
              <span className="mr-1 text-sm font-normal text-muted-foreground">{t.from}</span>
            )}
            {formatMoney(s.fromPriceCents)}
          </span>
          {s.specialEndsAt && (
            <s className="text-sm text-muted-foreground">
              <span className="sr-only">{t.home.regularPrice} </span>
              {formatMoney(s.regularPriceCents)}
            </s>
          )}
          <span className="text-sm text-muted-foreground">
            {s.durationMin} {t.min}
          </span>
          {s.specialEndsAt && (
            <span className="basis-full text-sm text-muted-foreground">
              {t.home.offerUntil(
                new Date(new Date(s.specialEndsAt).getTime() - 1)
                  .toLocaleDateString(locale === "es" ? "es-US" : "en-US", { timeZone: tz, month: "short", day: "numeric" })
                  .replace(".", ""),
              )}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

const glyph = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className: "size-4 shrink-0 opacity-80" };

function ClockGlyph() {
  return (
    <svg {...glyph}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
function PinGlyph() {
  return (
    <svg {...glyph}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}

/** "Today 3:30 PM", "Tomorrow 10:00 AM", "Fri 9:30 AM" (this week) or "Sat, Dec 12 9:30 AM", in the Shop's time zone. */
function when(
  iso: string,
  now: Date,
  tz: string,
  locale: Locale,
  t: Dictionary,
): string {
  const at = new Date(iso);
  const today = toLocal(now, tz).date;
  const day = toLocal(at, tz).date;
  const time = formatTime(at, tz, locale);
  if (day === today) return `${t.site.today} ${time}`;
  if (day === addDays(today, 1)) return `${t.site.tomorrow} ${time}`;
  const thisWeek = [2, 3, 4, 5, 6].some((n) => addDays(today, n) === day);
  const label = at.toLocaleDateString(
    intl(locale),
    thisWeek
      ? { timeZone: tz, weekday: "short" }
      : { timeZone: tz, weekday: "short", month: "short", day: "numeric" },
  );
  return `${label} ${time}`;
}

function availability(
  iso: string | null,
  now: Date,
  tz: string,
  locale: Locale,
  t: Dictionary,
): { text: string; state: "today" | "later" | "none" } {
  if (!iso) return { text: t.home.noOpenings, state: "none" };
  const day = toLocal(new Date(iso), tz).date;
  if (day === toLocal(now, tz).date)
    return { text: t.home.availableToday, state: "today" };
  return {
    text: t.home.nextFree(when(iso, now, tz, locale, t)),
    state: "later",
  };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
