import Link from "next/link";
import type { BookingEngine } from "@/server/booking-engine";
import { addDays, toLocal } from "@/server/booking-engine/time";
import { PhoneIcon } from "@/components/client-shell";
import { dictionaries, formatMoney, formatTime, type Dictionary, type Locale } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";

type Catalog = NonNullable<Awaited<ReturnType<BookingEngine["getShopCatalog"]>>>;
type Shop = Catalog["shop"];
type Barber = Catalog["barbers"][number];
type Service = Catalog["services"][number];

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const intl = (l: Locale) => (l === "es" ? "es-US" : "en-US");
const stagger = (i: number) => ({ "--i": i }) as React.CSSProperties;

/**
 * The Client home, /b/<shopSlug> (PRD "Simplified flow", R4 to R7, R17): one scroll, no bottom
 * bar. The Shop's front with the one primary button (booking with any free Barber), the
 * Barbers with their real next free time, the haircuts, then where to find the Shop. A server
 * component: no client JS beyond the shell's nav. Only the front enters (.c-in, once); the
 * rest is still. Photos below the fold load lazily.
 */
export function ClientHome({ catalog, locale, now }: { catalog: Catalog; locale: Locale; now: Date }) {
  const t = dictionaries[locale];
  const { shop, services, barbers } = catalog;
  const bookHref = `/b/${shop.slug}/book`;
  const takingBookings = services.length > 0 && barbers.length > 0;

  return (
    <div className="flex flex-col pb-4">
      <Front shop={shop} t={t} locale={locale} bookHref={takingBookings ? `${bookHref}?barber=any` : null} />

      {!takingBookings && (
        <div className="c-card mt-2 flex flex-col items-start gap-4 p-5">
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
        <>
          <section aria-labelledby="home-barbers" className="pt-10">
            <h2 id="home-barbers" className="c-h2">
              {t.home.barbersTitle}
            </h2>
            {/* A row that scrolls inside itself (the page never scrolls sideways), edge to edge. */}
            <ul className="c-home-row -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-1 pb-10 lg:mx-0 lg:px-0">
              {barbers.map((b) => (
                <li key={b.id} className={`flex snap-start ${barbers.length === 1 ? "w-full" : "w-[17rem] shrink-0"}`}>
                  <BarberCard barber={b} t={t} locale={locale} now={now} tz={shop.timezone} href={`${bookHref}?barber=${b.id}`} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="home-haircuts" className="pt-2">
            <h2 id="home-haircuts" className="c-h2">
              {t.home.haircutsTitle}
            </h2>
            <ul className="mt-4 grid grid-cols-2 gap-3">
              {services.map((s) => (
                <li key={s.id} className="flex">
                  <HaircutCard service={s} t={t} locale={locale} href={`${bookHref}?service=${s.id}`} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <Contact shop={shop} t={t} locale={locale} />
    </div>
  );
}

/** Cover (full-bleed, under the glass bar), logo, name, tagline and the one primary button. */
function Front({ shop, t, locale, bookHref }: { shop: Shop; t: Dictionary; locale: Locale; bookHref: string | null }) {
  const tagline = (locale === "es" ? shop.taglineEs : shop.taglineEn).trim() || t.home.taglineDefault;
  return (
    <div className="flex flex-col">
      {shop.coverUrl ? (
        <>
          <div className="c-photo relative mx-[calc(50%-50vw)] -mt-(--cbar-h) h-[clamp(15rem,60vw,26rem)] lg:h-[clamp(15rem,22vw,20rem)]">
            {/* Above the fold: fetched first; the fixed height keeps the layout still. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- Storage URLs, already sized on upload (<= 1600 px) */}
            <img src={shop.coverUrl} alt="" width={1600} height={800} fetchPriority="high" decoding="async" className="c-in-photo absolute inset-0 h-full w-full object-cover" />
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-black/35 to-transparent" />
            <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px bg-black/10" />
          </div>
          <div className="c-in relative z-10 -mt-11 flex" style={stagger(1)}>
            <Logo shop={shop} alt={t.shopLogo(shop.name)} size="size-22 text-2xl" />
          </div>
        </>
      ) : (
        <div className="c-in pt-8" style={stagger(1)}>
          <Logo shop={shop} alt={t.shopLogo(shop.name)} size="size-16 text-xl" />
        </div>
      )}
      <h1 className="c-in mt-4 text-[1.875rem] leading-[1.08] font-semibold tracking-[-0.03em] text-balance" style={stagger(2)}>
        {shop.name}
      </h1>
      <p className="c-in mt-2 max-w-[40ch] text-[1.0625rem] leading-snug text-pretty text-muted" style={stagger(3)}>
        {tagline}
      </p>
      {bookHref && (
        <div className="c-in mt-6 flex flex-col items-stretch gap-2.5" style={stagger(4)}>
          <Link href={bookHref} className={`c-btn c-btn-primary press w-full text-base! ${focusRing}`}>
            <span className="c-btn-label">
              {t.home.bookCta}
              <ArrowRight />
            </span>
          </Link>
          <p className="text-center text-sm text-muted">{t.home.bookCtaHint}</p>
        </div>
      )}
    </div>
  );
}

function BarberCard({ barber, t, locale, now, tz, href }: { barber: Barber; t: Dictionary; locale: Locale; now: Date; tz: string; href: string }) {
  const free = availability(barber.nextFreeAt, now, tz, locale, t);
  return (
    <article className="c-card flex w-full flex-col gap-4 p-4">
      <div className="flex items-center gap-3.5">
        {barber.photoUrl ? (
          <span className="c-photo size-16 shrink-0 rounded-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- Storage URLs, already sized on upload */}
            <img src={barber.photoUrl} alt="" width={128} height={128} loading="lazy" decoding="async" className="h-full w-full rounded-full object-cover" />
          </span>
        ) : (
          <span aria-hidden="true" className="c-avatar size-16 text-lg">
            {initials(barber.displayName)}
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="truncate text-[1.0625rem] leading-tight font-semibold tracking-[-0.015em]">{barber.displayName}</h3>
          {barber.specialties.length > 0 && <p className="line-clamp-2 text-sm leading-snug text-muted">{barber.specialties.join(" · ")}</p>}
        </div>
      </div>
      <p className={`flex items-center gap-2 text-sm ${free.today ? "font-medium text-ink" : "text-muted"}`}>
        <ClockIcon />
        {free.text}
      </p>
      <Link href={href} className={`c-btn c-btn-soft press mt-auto w-full ${focusRing}`}>
        {t.bookWith(barber.displayName)}
      </Link>
    </article>
  );
}

function HaircutCard({ service: s, t, locale, href }: { service: Service; t: Dictionary; locale: Locale; href: string }) {
  const name = locale === "es" ? s.nameEs : s.nameEn;
  const description = (locale === "es" ? s.descriptionEs : s.descriptionEn).trim();
  return (
    <Link href={href} className={`c-card lift press flex w-full flex-col overflow-hidden ${focusRing}`}>
      {s.photoUrl ? (
        <span className="c-photo block aspect-[4/3] rounded-none!">
          {/* eslint-disable-next-line @next/next/no-img-element -- Storage URLs, already sized on upload */}
          <img src={s.photoUrl} alt="" width={480} height={360} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        </span>
      ) : (
        // No photo: a clean name-only tile, the name set large on a quiet fill.
        <span className="c-home-tile flex aspect-[4/3] items-end p-3.5">
          <span className="line-clamp-3 text-lg leading-tight font-semibold tracking-[-0.02em] text-balance">{name}</span>
        </span>
      )}
      <span className="flex flex-1 flex-col gap-1.5 p-3.5">
        {s.photoUrl && <span className="line-clamp-2 leading-snug font-semibold">{name}</span>}
        {description && <span className="line-clamp-2 text-sm leading-snug text-muted">{description}</span>}
        <span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-1">
          <span className="flex items-baseline gap-1.5">
            {s.pricesVary && <span className="text-xs text-muted">{t.from}</span>}
            <span className="c-price">{formatMoney(s.fromPriceCents)}</span>
            {s.specialEndsAt && (
              <s className="text-sm text-muted tabular-nums">
                <span className="sr-only">{t.home.regularPrice} </span>
                {formatMoney(s.regularPriceCents)}
              </s>
            )}
          </span>
          <span className="text-sm text-muted tabular-nums">
            {s.durationMin} {t.min}
          </span>
        </span>
      </span>
    </Link>
  );
}

/** Where to find the Shop: its about text, address (opens Maps), phone, email, then the social links it filled in. */
function Contact({ shop, t, locale }: { shop: Shop; t: Dictionary; locale: Locale }) {
  const all: [string, string | null, React.ReactElement][] = [
    ["Instagram", shop.instagramUrl, <InstagramIcon key="i" />],
    ["Facebook", shop.facebookUrl, <FacebookIcon key="f" />],
    ["TikTok", shop.tiktokUrl, <TikTokIcon key="t" />],
    ["YouTube", shop.youtubeUrl, <YouTubeIcon key="y" />],
  ];
  // Only the links the Owner filled in, and only real web links.
  const socials = all.flatMap(([label, url, icon]) => (url && /^https:\/\//i.test(url) ? [{ label, url, icon }] : []));
  const rows = !!(shop.address || shop.phone || shop.contactEmail);
  // About (Q35): the Client's language, else the one the Owner wrote, marked with its own lang.
  const own = (locale === "es" ? shop.aboutEs : shop.aboutEn).trim();
  const other = (locale === "es" ? shop.aboutEn : shop.aboutEs).trim();
  const about = own || other;
  const aboutLang = own ? undefined : locale === "es" ? "en" : "es";
  if (!rows && !about && socials.length === 0) return null;
  const row = `c-row press w-full gap-3.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink`;

  return (
    <footer aria-labelledby="home-contact" className="pt-10">
      <h2 id="home-contact" className="c-h2">
        {t.home.findUs}
      </h2>
      {about && (
        <p lang={aboutLang} className="mt-3 max-w-[60ch] text-[0.9375rem] leading-relaxed text-pretty whitespace-pre-line text-muted">
          {about}
        </p>
      )}
      {rows && (
        <ul className="c-card mt-4 divide-y divide-line overflow-hidden [--sep:3.25rem]">
          {shop.address && (
            <li>
              <a href={`https://maps.google.com/?q=${encodeURIComponent(shop.address)}`} target="_blank" rel="noopener noreferrer" className={row}>
                <RowIcon>
                  <PinIcon />
                </RowIcon>
                <span className="min-w-0 flex-1 leading-snug">{shop.address}</span>
                <span className="sr-only">{t.openInMaps}</span>
                <ArrowOut />
              </a>
            </li>
          )}
          {shop.phone && (
            <li>
              <a href={telHref(shop.phone)} className={row}>
                <RowIcon>
                  <PhoneIcon />
                </RowIcon>
                <span className="sr-only">{t.home.callUs} </span>
                <span className="min-w-0 flex-1 tabular-nums">{formatPhone(shop.phone)}</span>
              </a>
            </li>
          )}
          {shop.contactEmail && (
            <li>
              <a href={`mailto:${shop.contactEmail}`} className={row}>
                <RowIcon>
                  <MailIcon />
                </RowIcon>
                <span className="sr-only">{t.home.emailUs} </span>
                <span className="min-w-0 flex-1 truncate">{shop.contactEmail}</span>
              </a>
            </li>
          )}
        </ul>
      )}
      {socials.length > 0 && (
        <nav aria-label={t.home.social} className="mt-4">
          <ul className="flex flex-wrap gap-2.5">
            {socials.map(({ label, url, icon }) => (
              <li key={label}>
                <a href={url} target="_blank" rel="noopener noreferrer" className={`c-chip press size-12 rounded-full! p-0! ${focusRing}`}>
                  {icon}
                  <span className="sr-only">
                    {label} {t.opensNewTab}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </footer>
  );
}

/**
 * "Available today", "Next: Tomorrow 10:00 AM", "Next: Fri 9:30 AM" (within a week) or with the
 * date further out, in the Shop's time zone. Null (nothing in 14 days) says so plainly.
 */
function availability(iso: string | null, now: Date, tz: string, locale: Locale, t: Dictionary): { text: string; today: boolean } {
  if (!iso) return { text: t.home.noOpenings, today: false };
  const at = new Date(iso);
  const today = toLocal(now, tz).date;
  const day = toLocal(at, tz).date;
  if (day === today) return { text: t.home.availableToday, today: true };
  const time = formatTime(at, tz, locale);
  if (day === addDays(today, 1)) return { text: t.home.nextFree(`${t.home.tomorrow} ${time}`), today: false };
  const thisWeek = [2, 3, 4, 5, 6].some((n) => addDays(today, n) === day);
  const dayLabel = at.toLocaleDateString(intl(locale), thisWeek ? { timeZone: tz, weekday: "short" } : { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
  return { text: t.home.nextFree(`${dayLabel} ${time}`), today: false };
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

function Logo({ shop, alt, size }: { shop: Shop; alt: string; size: string }) {
  if (shop.logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Storage URLs, already sized on upload
      <img src={shop.logoUrl} alt={alt} width={160} height={160} decoding="async" className={`${size} shrink-0 rounded-full bg-surface object-cover ring-4 ring-paper`} />
    );
  }
  return (
    <span role="img" aria-label={alt} className={`c-card grid ${size} shrink-0 place-items-center rounded-full! font-semibold tracking-[-0.02em]`}>
      {initials(shop.name)}
    </span>
  );
}

function RowIcon({ children }: { children: React.ReactNode }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-raised text-ink">{children}</span>;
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
function ArrowOut() {
  return (
    <svg {...svgProps} className="h-4 w-4 shrink-0 text-muted">
      <path d="M8 16 16 8M9 8h7v7" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg {...svgProps} className="h-4 w-4 shrink-0">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
function PinIcon() {
  return (
    <svg {...svgProps} className="h-4 w-4">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.25" />
    </svg>
  );
}
function MailIcon() {
  return (
    <svg {...svgProps} className="h-4 w-4">
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <path d="m4.5 7 7.5 6 7.5-6" />
    </svg>
  );
}
function InstagramIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.2 6.8h.01" strokeWidth={2.2} />
    </svg>
  );
}
function FacebookIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <path d="M15.5 3.5h-2.25A3.75 3.75 0 0 0 9.5 7.25V20.5M6.5 11h8" />
    </svg>
  );
}
function TikTokIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <path d="M13.5 3.5v11.25a3.75 3.75 0 1 1-3.75-3.75" />
      <path d="M13.5 3.5c.4 2.6 2.3 4.4 5 4.6" />
    </svg>
  );
}
function YouTubeIcon() {
  return (
    <svg {...svgProps} className="h-5 w-5">
      <rect x="2.75" y="5.5" width="18.5" height="13" rx="4" />
      <path d="M10.25 9.5v5l4.25-2.5-4.25-2.5Z" />
    </svg>
  );
}
