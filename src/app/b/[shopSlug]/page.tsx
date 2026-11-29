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

/** The tab and search title is the shop's own name, not ours: this is the shop's site. */
export async function generateMetadata(props: PageProps<"/b/[shopSlug]">): Promise<Metadata> {
  const { shopSlug } = await props.params;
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

/** The shop's site (what the QR code opens). Booking itself is /b/<shopSlug>/book. */
export default function ShopHomePage(props: PageProps<"/b/[shopSlug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ShopHome params={props.params} />
    </Suspense>
  );
}

async function ShopHome({ params }: { params: Promise<{ shopSlug: string }> }) {
  const { shopSlug } = await params;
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

/** Shaped like the site: the dark hero (name, tagline, button), then a row of cards. */
function Loading() {
  const bar = "rounded-md bg-white/10 motion-safe:animate-pulse";
  return (
    <div className="landing sh-site flex min-h-dvh w-full flex-col overflow-x-clip" aria-busy="true">
      <div className="flex min-h-[88svh] flex-col items-center justify-center gap-4 px-6 text-center md:min-h-[80vh]">
        <div className={`h-12 w-64 max-w-full ${bar}`} />
        <div className={`h-5 w-72 max-w-full ${bar}`} />
        <div className="mt-4 h-14 w-full max-w-xs rounded-full bg-white/10 motion-safe:animate-pulse" />
      </div>
      <div className="mx-auto flex w-full max-w-5xl gap-4 overflow-hidden px-6 pb-16">
        {[0, 1, 2].map((i) => (
          <div key={i} className="lx-card aspect-[4/5] w-[15.5rem] shrink-0 motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}
