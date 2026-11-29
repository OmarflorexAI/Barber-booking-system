import Link from "next/link";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";
import { mapsHref, telHref } from "./site-lib";
import { Container, focusRing } from "./site-ui";

const link = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-[0.9375rem] text-muted-foreground transition-colors hover:text-foreground ${focusRing}`;

/**
 * The shop's footer: its name with the address and phone under it, a Book button, then Privacy
 * and Terms and a small "Powered by Barber Master". The hours live in Visit, right above, so the
 * footer does not repeat them. No login link: staff have their own door.
 */
export function SiteFooter({
  shop,
  bookHref,
  canBook,
  t,
}: {
  shop: { name: string; address: string | null; phone: string | null };
  bookHref: string;
  canBook: boolean;
  t: Dictionary;
}) {
  const s = t.site;
  return (
    <footer id="site-footer" className="l-foot pt-14 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pt-16 md:pb-10">
      <Container>
        <div className="flex flex-col gap-7 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="text-3xl leading-[1.05] font-semibold tracking-[-0.035em] text-balance break-words sm:text-4xl">{shop.name}</p>
            {(shop.address || shop.phone) && (
              <div className="mt-3 flex flex-col items-start gap-x-6 sm:flex-row sm:flex-wrap">
                {shop.address && (
                  <a href={mapsHref(shop.address)} target="_blank" rel="noopener noreferrer" className={`${link} justify-start text-left`}>
                    <span className="text-pretty">{shop.address}</span>
                    <span className="sr-only"> {t.opensNewTab}</span>
                  </a>
                )}
                {shop.phone && (
                  <a href={telHref(shop.phone)} className={`${link} justify-start tabular-nums`}>
                    {formatPhone(shop.phone)}
                  </a>
                )}
              </div>
            )}
          </div>
          {canBook && (
            <Link href={bookHref} className="sh-btn inline-flex min-h-12 shrink-0 items-center justify-center self-start rounded-full px-8 text-[0.9375rem] font-semibold md:self-auto">
              {s.bookNow}
            </Link>
          )}
        </div>

        <div className="mt-10 flex flex-col gap-1 border-t border-white/10 pt-4 md:mt-16 md:flex-row md:items-center md:justify-between">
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
