import Link from "next/link";
import { Container, focusRing } from "@/app/_landing/ui";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";
import { groupWeek, hasHours, mapsHref, telHref, type WeekHours } from "./site-lib";

const link = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-[0.9375rem] text-muted-foreground transition-colors hover:text-foreground ${focusRing}`;

/**
 * The shop's footer: its name, address, hours, phone and a Book button, then Privacy and Terms
 * and a small "Powered by Barber Master". No login link: staff have their own door.
 */
export function SiteFooter({
  shop,
  week,
  bookHref,
  canBook,
  t,
  locale,
}: {
  shop: { name: string; address: string | null; phone: string | null };
  week: WeekHours;
  bookHref: string;
  canBook: boolean;
  t: Dictionary;
  locale: Locale;
}) {
  const s = t.site;
  const groups = hasHours(week) ? groupWeek(week, locale, s.closed) : [];
  return (
    <footer className="l-foot pt-[calc(40px+4vh)] pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-10">
      <Container>
        <div className="grid gap-10 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col items-start gap-5">
            <p className="text-3xl leading-[1.05] font-semibold tracking-[-0.035em] text-balance break-words sm:text-4xl">{shop.name}</p>
            {canBook && (
              <Link href={bookHref} className="sh-btn inline-flex min-h-12 items-center justify-center rounded-full px-7 text-[0.9375rem] font-semibold">
                {s.bookNow}
              </Link>
            )}
          </div>
          {(shop.address || shop.phone) && (
            <div className="flex flex-col items-start gap-1 text-[0.9375rem]">
              {shop.address && (
                <a href={mapsHref(shop.address)} target="_blank" rel="noopener noreferrer" className={`${link} py-2 text-foreground`}>
                  <span className="text-pretty">{shop.address}</span>
                  <span className="sr-only"> {t.opensNewTab}</span>
                </a>
              )}
              {shop.phone && (
                <a href={telHref(shop.phone)} className={`${link} tabular-nums`}>
                  {formatPhone(shop.phone)}
                </a>
              )}
            </div>
          )}
          {groups.length > 0 && (
            <dl className="flex flex-col gap-1 text-[0.9375rem]">
              {groups.map((g) => (
                <div key={g.days} className="flex justify-between gap-4 py-1 md:flex-col md:gap-0">
                  <dt className="text-foreground">{g.days}</dt>
                  <dd className="text-muted-foreground tabular-nums">{g.text}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <div className="mt-12 flex flex-col gap-1 border-t border-white/10 pt-4 md:mt-16 md:flex-row md:items-center md:justify-between">
          <nav aria-label={s.footerLinks}>
            <ul className="flex flex-wrap items-center gap-x-6">
              <li>
                <Link href="/privacy" className={link}>
                  {s.privacy}
                </Link>
              </li>
              <li>
                <Link href="/terms" className={link}>
                  {s.terms}
                </Link>
              </li>
            </ul>
          </nav>
          <p className="py-2 text-xs text-muted-foreground">
            {s.poweredBy}{" "}
            <Link href="/" className={`inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 hover:text-foreground ${focusRing}`}>
              Barber Master
            </Link>
          </p>
        </div>
      </Container>
    </footer>
  );
}
