import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { HtmlLang } from "@/app/_landing/html-lang";
import { DEFAULT_ACCENT, isAccent } from "@/lib/accents";
import { getLocale } from "@/lib/i18n/server";
import { bookingEngine, reviews } from "@/server/engine";
import { ClientHome } from "./home";
import { getShopWeekHours } from "./site-lib";

/** The shop site's title and description; `/` uses it for the demo shop too. */
export async function shopSiteMetadata(shopSlug: string): Promise<Metadata> {
  const shop = await shopMeta(shopSlug);
  if (!shop) return {};
  return {
    title: { absolute: shop.name },
    description: shop.tagline || undefined,
    openGraph: { title: shop.name, description: shop.tagline || undefined, siteName: shop.name, type: "website" },
  };
}

async function shopMeta(slug: string): Promise<{ name: string; tagline: string } | null> {
  "use cache";
  cacheLife("minutes");
  const catalog = await bookingEngine().getShopCatalog(slug, new Date());
  if (!catalog) return null;
  return { name: catalog.shop.name, tagline: catalog.shop.taglineEn || catalog.shop.taglineEs };
}

/** The whole shop site for one slug. `/` renders it for the demo shop (src/app/page.tsx). */
export function ShopSite({ slug }: { slug: string | Promise<string> }) {
  return (
    <Suspense fallback={<Loading />}>
      <ShopHome slug={slug} />
    </Suspense>
  );
}

async function ShopHome({ slug }: { slug: string | Promise<string> }) {
  const shopSlug = await slug;
  await connection(); // prices and next free times depend on "now", so never prerender
  const now = new Date();
  const [locale, catalog] = await Promise.all([getLocale(), bookingEngine().getShopCatalog(shopSlug, now)]);
  if (!catalog) notFound();
  const [shopReviews, week] = await Promise.all([reviews().listShopReviews({ shopId: catalog.shop.id, limit: 24 }), getShopWeekHours(catalog.shop.id)]);
  const accent = isAccent(catalog.shop.accent) ? catalog.shop.accent : DEFAULT_ACCENT;
  return (
    // `landing` is the near-black theme shared with our own page; data-accent paints the Book buttons (.sh-site in globals.css).
    <div data-accent={accent} className="landing sh-site relative flex min-h-dvh w-full flex-col overflow-x-clip">
      <HtmlLang lang={locale} />
      <ClientHome catalog={catalog} locale={locale} now={now} reviews={shopReviews} week={week} />
    </div>
  );
}

/** Shaped like the site: the hero with its name, tagline and button on the lower edge, then a row of cards. */
function Loading() {
  const bar = "rounded-md bg-white/10 motion-safe:animate-pulse";
  return (
    <div className="landing sh-site flex min-h-dvh w-full flex-col overflow-x-clip" aria-busy="true">
      <div className="mx-auto flex min-h-[92svh] w-full max-w-6xl flex-col justify-end gap-4 px-4 pb-10 sm:px-6 md:min-h-[88vh] md:pb-20">
        <div className={`h-14 w-72 max-w-full ${bar}`} />
        <div className={`h-5 w-64 max-w-full ${bar}`} />
        <div className="mt-4 h-14 w-full rounded-full bg-white/10 motion-safe:animate-pulse sm:w-44" />
      </div>
      <div className="mx-auto flex w-full max-w-6xl gap-3 overflow-hidden px-4 pb-16 sm:px-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="lx-card aspect-[4/5] w-[16.5rem] shrink-0 motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}
