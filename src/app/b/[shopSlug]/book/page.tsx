import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DEFAULT_ACCENT, isAccent } from "@/lib/accents";
import { getLocale } from "@/lib/i18n/server";
import { bookingEngine } from "@/server/engine";
import { BookingFlow, type BookingPreset } from "../booking-flow";

/**
 * Booking, /b/<shopSlug>/book. The home's buttons arrive with a choice made:
 * `?barber=<id|any>` and/or `?service=<id>`. Unknown ids are ignored, and so is a Barber who
 * doesn't do the preset Service (the Barber step then lists who does).
 */
export default function ShopBookingPage(props: PageProps<"/b/[shopSlug]/book">) {
  return (
    <Suspense fallback={<Loading />}>
      <ShopBooking params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ShopBooking({ params, searchParams }: { params: Promise<{ shopSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ shopSlug }, query] = await Promise.all([params, searchParams]);
  await connection(); // prices depend on "now" (specials end), so never prerender
  const [locale, catalog] = await Promise.all([getLocale(), bookingEngine().getShopCatalog(shopSlug, new Date())]);
  if (!catalog) notFound();

  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const serviceId = catalog.services.find((s) => s.id === one(query.service))?.id ?? null;
  const wanted = one(query.barber);
  const barber = catalog.barbers.find((b) => b.id === wanted);
  let barberId: string | null = wanted === "any" ? "any" : (barber?.id ?? null);
  if (barber && (serviceId ? !barber.services[serviceId] : Object.keys(barber.services).length === 0)) barberId = null;
  const preset: BookingPreset = { serviceId, barberId }; // the flow starts past these steps

  const accent = isAccent(catalog.shop.accent) ? catalog.shop.accent : DEFAULT_ACCENT;
  return (
    <div data-accent={accent} className="contents">
      <BookingFlow catalog={catalog} locale={locale} preset={preset} homeHref={`/b/${catalog.shop.slug}`} />
    </div>
  );
}

/** Shaped like a step: the glass bar, the Shop's line, the step counter, a ruled list. */
function Loading() {
  return (
    <div className="client-page flex min-h-dvh w-full flex-col" aria-busy="true">
      <div className="px-3 pt-3">
        <div className="c-bar mx-auto flex h-16 max-w-3xl items-center justify-between gap-2 rounded-full pr-[11px] pl-4">
          <div className="size-7 rounded-full bg-raised" />
          <div className="flex items-center gap-2">
            <div className="h-4 w-16 rounded-full bg-raised" />
            <div className="h-11 w-[8.25rem] rounded-full border border-line" />
          </div>
        </div>
      </div>
      <main className="mx-auto flex w-full max-w-lg flex-col px-4">
        <div className="flex flex-col gap-2 pt-6 pb-4">
          <div className="h-6 w-48 rounded-md bg-raised motion-safe:animate-pulse" />
          <div className="h-4 w-56 rounded-md bg-raised motion-safe:animate-pulse" />
        </div>
        <div className="flex min-h-11 items-center justify-end border-t border-line pt-2">
          <div className="h-4 w-36 rounded-md bg-raised motion-safe:animate-pulse" />
        </div>
        <div className="mt-3 mb-5 h-8 w-52 rounded-md bg-raised motion-safe:animate-pulse" />
        <div className="c-card divide-y divide-line overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex min-h-16 items-center justify-between gap-4 px-4 py-3">
              <div className="flex flex-col gap-2">
                <div className="h-4 w-32 rounded-md bg-raised motion-safe:animate-pulse" />
                <div className="h-3.5 w-16 rounded-md bg-raised motion-safe:animate-pulse" />
              </div>
              <div className="h-4 w-12 rounded-md bg-raised motion-safe:animate-pulse" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
