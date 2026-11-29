import { Container, focusRing } from "@/app/_landing/ui";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatPhone } from "@/lib/phone";
import { hasHours, mapsHref, telHref, WEEK_ORDER, weekdayName, windowText, type WeekHours } from "./site-lib";

type Shop = {
  name: string;
  phone: string | null;
  address: string | null;
  contactEmail: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  tiktokUrl: string | null;
  youtubeUrl: string | null;
};

const pill = `inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/25 px-5 text-[0.9375rem] font-medium text-foreground transition-colors duration-200 hover:bg-white/10 ${focusRing}`;

/** The social links a shop filled in. Only https URLs become links. */
export function socialLinks(shop: Shop) {
  return [
    { label: "Instagram", url: shop.instagramUrl },
    { label: "Facebook", url: shop.facebookUrl },
    { label: "TikTok", url: shop.tiktokUrl },
    { label: "YouTube", url: shop.youtubeUrl },
  ].filter((s): s is { label: string; url: string } => !!s.url && s.url.startsWith("https://"));
}

/**
 * Visit: the weekly hours, the address with a directions link, a tap-to-call phone, the email
 * and the social links. Every piece that the shop has not filled in is left out, and with none of
 * them the whole section disappears.
 */
export function Visit({ shop, week, today, t, locale }: { shop: Shop; week: WeekHours; today: number; t: Dictionary; locale: Locale }) {
  const s = t.site;
  const social = socialLinks(shop);
  const showHours = hasHours(week);
  if (!showHours && !shop.address && !shop.phone && !shop.contactEmail && social.length === 0) return null;

  return (
    <section id="visit" aria-labelledby="visit-title" className="scroll-mt-4 py-[calc(40px+6vh)]">
      <Container>
        <h2 id="visit-title" className="lx-h2 text-center">
          {s.visitTitle}
        </h2>
        <div className={`mt-10 grid gap-4 ${showHours ? "md:grid-cols-2" : "mx-auto max-w-xl"}`}>
          {showHours && (
            <div className="lx-card p-5 sm:p-6">
              <h3 className="text-lg font-semibold tracking-[-0.02em]">{s.hoursTitle}</h3>
              <dl className="mt-3 divide-y divide-white/10">
                {WEEK_ORDER.map((wd) => {
                  const w = week[wd] ?? null;
                  const isToday = wd === today;
                  return (
                    <div
                      key={wd}
                      aria-current={isToday ? "date" : undefined}
                      className={`flex min-h-11 items-center justify-between gap-4 text-[0.9375rem] ${isToday ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                    >
                      <dt>
                        {weekdayName(wd, locale, "long")}
                        {isToday && <span className="sr-only"> ({s.openToday})</span>}
                      </dt>
                      <dd className="tabular-nums">{windowText(w, s.closed)}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          )}
          <div className="lx-card flex flex-col gap-6 p-5 sm:p-6">
            {shop.address && (
              <div className="flex flex-col items-start gap-3">
                <p className="flex items-start gap-3 text-lg leading-snug font-semibold tracking-[-0.02em]">
                  <PinIcon />
                  <span className="text-pretty">{shop.address}</span>
                </p>
                <a href={mapsHref(shop.address)} target="_blank" rel="noopener noreferrer" className={pill}>
                  {s.getDirections}
                  <span className="sr-only"> {t.opensNewTab}</span>
                  <ArrowUpRight />
                </a>
              </div>
            )}
            {shop.phone && (
              <a href={telHref(shop.phone)} className={`${pill} self-start tabular-nums`}>
                <PhoneGlyph />
                {s.call(formatPhone(shop.phone))}
              </a>
            )}
            {shop.contactEmail && (
              <a href={`mailto:${shop.contactEmail}`} className={`${focusRing} -mx-1 inline-flex min-h-11 items-center self-start rounded-md px-1 text-[0.9375rem] break-all text-muted-foreground underline underline-offset-4 hover:text-foreground`}>
                {shop.contactEmail}
              </a>
            )}
            {social.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground">{s.socialTitle}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {social.map((l) => (
                    <li key={l.label}>
                      <a href={l.url} target="_blank" rel="noopener noreferrer" className={`${pill} min-h-11 px-4 text-sm`}>
                        {l.label}
                        <span className="sr-only"> {t.opensNewTab}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

function PinIcon() {
  return (
    <svg {...svg} className="mt-0.5 size-5 shrink-0">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}
function ArrowUpRight() {
  return (
    <svg {...svg} className="size-4 shrink-0">
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  );
}
function PhoneGlyph() {
  return (
    <svg {...svg} className="size-4 shrink-0">
      <path d="M6.6 3.5h-2a1.5 1.5 0 0 0-1.5 1.6 16.5 16.5 0 0 0 15.8 15.8 1.5 1.5 0 0 0 1.6-1.5v-2a1.5 1.5 0 0 0-1.2-1.5l-3-.7a1.5 1.5 0 0 0-1.5.5l-.9 1.1a12 12 0 0 1-5.7-5.7l1.1-.9a1.5 1.5 0 0 0 .5-1.5l-.7-3A1.5 1.5 0 0 0 6.6 3.5Z" />
    </svg>
  );
}
