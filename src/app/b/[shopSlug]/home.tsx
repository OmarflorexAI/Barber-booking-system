import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { LiveDot } from "@/app/_landing/live-dot";
import { Container, focusRing } from "@/app/_landing/ui";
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
import { ShopReviews } from "./reviews";
import { SiteFooter } from "./site-footer";
import { todayWeekday, type WeekHours } from "./site-lib";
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
 * The shop's site, /b/<shopSlug>: the template every shop shares, in the landing's design
 * language (near-black, full-bleed hero photo, photo cards, the draggable haircut row, the
 * reviews marquee). Order: hero, barbers, haircut menu, visit, reviews, footer. No navbar and no
 * login link; the only chrome is the EN/ES switch over the hero and, on phones, a Book bar once
 * the hero is gone. The shop's accent color paints the Book buttons (.sh-btn).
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
          className="relative isolate flex min-h-[88svh] flex-col overflow-hidden bg-black md:min-h-[80vh]"
        >
          <Image
            src={shop.coverUrl ?? DEFAULT_COVER}
            alt=""
            fill
            quality={85}
            sizes="100vw"
            loading="eager"
            fetchPriority="high"
            className="-z-20 object-cover object-center"
          />
          <div aria-hidden className="hero-veil absolute inset-0 -z-10" />
          <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10">
            <LanguageToggle
              locale={locale}
              label={t.otherLang}
              className="sh-lang"
            />
          </div>
          <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 pt-20 pb-16 text-center">
            {shop.logoUrl && (
              <Image
                src={shop.logoUrl}
                alt={t.shopLogo(shop.name)}
                width={72}
                height={72}
                className="hero-rise mb-6 size-[4.5rem] rounded-2xl bg-black/40 object-contain p-1"
              />
            )}
            <h1
              id="shop-title"
              className="hero-rise max-w-[18ch] text-4xl leading-[1.06] font-medium tracking-[-0.035em] text-balance break-words text-white sm:text-5xl lg:max-w-[20ch] lg:text-7xl"
            >
              {shop.name}
            </h1>
            <p
              className="hero-rise mt-5 max-w-xl text-lg leading-relaxed text-pretty text-white"
              style={delay(80)}
            >
              {tagline}
            </p>
            {canBook ? (
              <div
                className="hero-rise mt-8 flex w-full flex-col items-center gap-4"
                style={delay(160)}
              >
                <Link
                  href={`${bookHref}?barber=any`}
                  className="sh-btn inline-flex min-h-14 w-full max-w-xs items-center justify-center rounded-full px-8 text-base font-semibold"
                >
                  {s.bookNow}
                </Link>
                {soonest && (
                  <p className="flex items-center gap-2.5 text-[0.9375rem] text-white tabular-nums">
                    <LiveDot />
                    {s.nextOpening(
                      when(soonest, now, shop.timezone, locale, t),
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div
                className="hero-rise mt-8 flex flex-col items-center gap-4"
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
          </div>
        </section>

        {canBook && (
          <>
            <section
              id="barbers"
              aria-labelledby="barbers-title"
              className="scroll-mt-4 pt-[calc(40px+6vh)]"
            >
              <Container>
                <h2 id="barbers-title" className="lx-h2 text-center">
                  {t.home.barbersTitle}
                </h2>
                {/* Phones: a row that scrolls inside itself (the page never scrolls sideways). Desktop: three across. */}
                <ul className="lx-row -mx-6 mt-8 flex snap-x snap-mandatory scroll-px-6 gap-4 overflow-x-auto px-6 pt-1 pb-10 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
                  {barbers.map((b) => (
                    <li
                      key={b.id}
                      className="flex w-[15.5rem] shrink-0 snap-start lg:w-auto"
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
              className="scroll-mt-4 pt-[calc(24px+4vh)]"
            >
              <Container>
                <h2 id="haircuts-title" className="lx-h2 text-center">
                  {t.home.haircutsTitle}
                </h2>
                <CutsRow
                  label={t.home.haircutsTitle}
                  prevLabel={s.haircutsPrev}
                  nextLabel={s.haircutsNext}
                >
                  {services.map((svc) => (
                    <li
                      key={svc.id}
                      className="flex w-[10.5rem] shrink-0 snap-start sm:w-[12rem] lg:w-[calc((100%-4rem)/5)]"
                    >
                      <HaircutTile
                        service={svc}
                        t={t}
                        locale={locale}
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
        week={week}
        bookHref={bookHref}
        canBook={canBook}
        t={t}
        locale={locale}
      />
      {canBook && (
        <StickyBook
          href={`${bookHref}?barber=any`}
          label={s.bookNow}
          heroId={HERO_ID}
        />
      )}
    </>
  );
}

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
    <article className="lx-card flex w-full flex-col overflow-hidden">
      <div className="lx-photo relative aspect-[4/5]">
        {barber.photoUrl ? (
          <Image
            src={barber.photoUrl}
            alt=""
            fill
            quality={85}
            sizes="(min-width: 1024px) 20rem, 15.5rem"
            className="object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="lx-initials absolute inset-0 grid place-items-center text-4xl font-semibold tracking-[-0.03em]"
          >
            {initials(barber.displayName)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="text-center text-[1.1875rem] leading-tight font-semibold tracking-[-0.02em] text-foreground">
          {barber.displayName}
        </h3>
        {specialties.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            <span className="lx-pill">{t.specialties}</span>
            <ul className="lx-list flex flex-col gap-1 text-sm leading-snug text-muted-foreground">
              {specialties.map((sp) => (
                <li key={sp}>{sp}</li>
              ))}
            </ul>
          </div>
        )}
        <p
          className={`mt-auto flex items-center gap-2 text-sm ${free.state === "today" ? "font-medium text-foreground" : "text-muted-foreground"}`}
        >
          <span aria-hidden="true" className="lx-dot" data-state={free.state} />
          {free.text}
        </p>
        <Link
          href={href}
          className="sh-btn flex min-h-12 w-full items-center justify-center rounded-full px-5 text-[0.9375rem] font-semibold"
        >
          {t.bookWith(barber.displayName)}
        </Link>
      </div>
    </article>
  );
}

/** A haircut: photo with a glass label bar along the bottom, name first so the link reads as the haircut, then price and time. */
function HaircutTile({
  service: s,
  t,
  locale,
  href,
}: {
  service: Service;
  t: Dictionary;
  locale: Locale;
  href: string;
}) {
  const name = (locale === "es" ? s.nameEs : s.nameEn) || s.nameEn;
  return (
    <Link
      href={href}
      className={`lx-card lx-cut relative flex aspect-[4/5] w-full flex-col justify-end overflow-hidden ${focusRing}`}
    >
      {s.photoUrl ? (
        <span className="lx-photo absolute inset-0">
          <Image
            src={s.photoUrl}
            alt=""
            fill
            quality={85}
            sizes="(min-width: 640px) 12rem, 10.5rem"
            draggable={false}
            className="lx-cut-img object-cover"
          />
        </span>
      ) : (
        <span aria-hidden="true" className="lx-initials absolute inset-0" />
      )}
      <span className="lx-cut-bar relative flex flex-col gap-0.5 px-3 py-2.5">
        <span className="line-clamp-2 text-[0.9375rem] leading-tight font-semibold">
          {name}
        </span>
        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[0.8125rem] tabular-nums">
          {s.pricesVary && <span className="lx-dim">{t.from}</span>}
          <span className="font-semibold">{formatMoney(s.fromPriceCents)}</span>
          {s.specialEndsAt && (
            <s className="lx-dim">
              <span className="sr-only">{t.home.regularPrice} </span>
              {formatMoney(s.regularPriceCents)}
            </s>
          )}
          <span className="lx-dim" aria-hidden="true">
            ·
          </span>
          <span className="lx-dim">
            {s.durationMin} {t.min}
          </span>
        </span>
      </span>
    </Link>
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
