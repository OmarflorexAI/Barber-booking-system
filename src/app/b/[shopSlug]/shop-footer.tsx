import { PhoneIcon } from "@/components/client-shell";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";
import type { BookingEngine } from "@/server/booking-engine";

/**
 * The Client pages' footer (the Client home and the booking screen): the Shop's about text,
 * address, email, phone and social links. Extracted from home.tsx unchanged. No hooks, so it
 * renders in server and client components alike.
 */
type Shop = NonNullable<Awaited<ReturnType<BookingEngine["getShopCatalog"]>>>["shop"];

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** Where to find the Shop: its about text, address (opens Maps), email, phone (tap to call), then the social links it filled in. */
export function ShopFooter({ shop, t, locale }: { shop: Shop; t: Dictionary; locale: Locale }) {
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
  const item = `c-home-contact press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`;

  return (
    <footer aria-labelledby="home-contact" className="c-home-wide c-home-foot mt-10 pt-8">
      <h2 id="home-contact" className="sr-only">
        {t.home.findUs}
      </h2>
      {about && (
        <p lang={aboutLang} className="mx-auto mb-5 max-w-[60ch] text-center text-[0.9375rem] leading-relaxed text-pretty whitespace-pre-line text-muted">
          {about}
        </p>
      )}
      {rows && (
        <ul className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-x-8">
          {shop.address && (
            <li>
              <a href={`https://maps.google.com/?q=${encodeURIComponent(shop.address)}`} target="_blank" rel="noopener noreferrer" className={item}>
                <PinIcon />
                <span className="min-w-0 leading-snug">{shop.address}</span>
                <span className="sr-only">{t.openInMaps}</span>
              </a>
            </li>
          )}
          {shop.contactEmail && (
            <li>
              <a href={`mailto:${shop.contactEmail}`} className={item}>
                <MailIcon />
                <span className="sr-only">{t.home.emailUs} </span>
                <span className="min-w-0 truncate">{shop.contactEmail}</span>
              </a>
            </li>
          )}
          {shop.phone && (
            <li>
              <a href={telHref(shop.phone)} className={item}>
                <PhoneIcon className="c-home-contact-icon h-[1.125rem] w-[1.125rem] shrink-0" />
                <span className="sr-only">{t.home.callUs} </span>
                <span className="tabular-nums">{formatPhone(shop.phone)}</span>
              </a>
            </li>
          )}
        </ul>
      )}
      {socials.length > 0 && (
        <nav aria-label={t.home.social} className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <span aria-hidden="true" className="text-sm font-semibold">
            {t.home.followUs}
          </span>
          <ul className="flex flex-wrap gap-2.5">
            {socials.map(({ label, url, icon }) => (
              <li key={label}>
                <a href={url} target="_blank" rel="noopener noreferrer" className={`c-home-social press ${focusRing}`}>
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

function PinIcon() {
  return (
    <svg {...svgProps} className="c-home-contact-icon h-[1.125rem] w-[1.125rem] shrink-0">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.25" />
    </svg>
  );
}
function MailIcon() {
  return (
    <svg {...svgProps} className="c-home-contact-icon h-[1.125rem] w-[1.125rem] shrink-0">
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
