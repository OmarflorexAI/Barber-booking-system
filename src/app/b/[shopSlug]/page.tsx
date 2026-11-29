import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ClientShell } from "@/components/client-shell";
import { DEFAULT_ACCENT, isAccent } from "@/lib/accents";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { getLocale } from "@/lib/i18n/server";
import { bookingEngine, reviews } from "@/server/engine";
import { ClientHome } from "./home";

/** The Client home (what the QR code opens). Booking itself is /b/<shopSlug>/book. */
export default function ShopHomePage(props: PageProps<"/b/[shopSlug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ShopHome params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ShopHome({ params, searchParams }: { params: Promise<{ shopSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ shopSlug }, query] = await Promise.all([params, searchParams]);
  await connection(); // prices and next free times depend on "now", so never prerender
  const now = new Date();
  const [locale, catalog] = await Promise.all([getLocale(), bookingEngine().getShopCatalog(shopSlug, now)]);
  if (!catalog) notFound();
  const shopReviews = await reviews().listShopReviews({ shopId: catalog.shop.id, limit: 24 });
  // Opened from our landing ("See a real booking page"): the top bar offers the way back.
  const fromSite = query.from === "site";
  const accent = isAccent(catalog.shop.accent) ? catalog.shop.accent : DEFAULT_ACCENT;
  return (
    // The Shop's accent (globals.css → "Client page accent"); `contents` keeps the layout untouched.
    <div data-accent={accent} className="contents">
      <ClientShell locale={locale} t={dictionaries[locale]} shop={null} backHref={fromSite ? (locale === "es" ? "/es" : "/") : undefined}>
        <ClientHome catalog={catalog} locale={locale} now={now} reviews={shopReviews} />
      </ClientShell>
    </div>
  );
}

/** Shaped like the home: the glass bar over the dark hero (name, tagline, button, steps), a Barber card, haircut tiles. */
function Loading() {
  const bar = "rounded-md bg-raised motion-safe:animate-pulse";
  const dark = "rounded-md bg-white/12 motion-safe:animate-pulse";
  return (
    <div className="client-page relative flex min-h-dvh w-full flex-col overflow-x-clip" aria-busy="true">
      <div className="absolute inset-x-0 top-0 z-10 px-3 pt-3">
        <div className="c-bar mx-auto flex h-16 max-w-3xl items-center justify-between gap-2 rounded-full pr-[11px] pl-4">
          <div className="size-7 rounded-full bg-raised" />
          <div className="flex items-center gap-2">
            <div className="h-4 w-16 rounded-full bg-raised" />
            <div className="h-11 w-[8.25rem] rounded-full border border-line" />
          </div>
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-lg flex-col px-4 lg:max-w-[38rem] lg:px-0">
        {/* The dark hero (both themes), shaped like the home's: name, tagline, button, the steps strip. */}
        <div className="c-home-hero c-home-hero-plain mx-[calc(50%-50vw)]">
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-[calc(var(--cbar-h)+1.75rem)] pb-5 lg:pt-[calc(var(--cbar-h)+3rem)] lg:pb-8">
            <div className={`mt-2 h-12 w-64 max-w-full ${dark}`} />
            <div className={`mt-4 h-5 w-72 max-w-full ${dark}`} />
            <div className={`mt-2 h-4 w-44 ${dark}`} />
            <div className="mt-6 h-14 w-full max-w-sm rounded-full bg-white/12" />
            <div className="c-home-steps mt-7 h-[4.5rem] w-full sm:h-14" />
          </div>
        </div>
        <div className={`mx-auto mt-10 h-7 w-36 ${bar}`} />
        <div className="c-card mt-4 flex flex-col gap-4 p-4">
          <div className="flex items-center gap-3.5">
            <div className="size-16 rounded-full bg-raised" />
            <div className="flex flex-col gap-2">
              <div className={`h-4 w-24 ${bar}`} />
              <div className={`h-3.5 w-36 ${bar}`} />
            </div>
          </div>
          <div className="h-12 rounded-full bg-raised" />
        </div>
        <div className={`mt-10 h-7 w-32 ${bar}`} />
        <div className="mt-4 grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="c-card overflow-hidden">
              <div className="aspect-[4/3] bg-raised" />
              <div className="flex flex-col gap-2 p-3.5">
                <div className={`h-4 w-24 ${bar}`} />
                <div className={`h-3.5 w-16 ${bar}`} />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
