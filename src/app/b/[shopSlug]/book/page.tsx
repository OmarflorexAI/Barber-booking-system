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

/** Shaped like the booking: the glass bar over the dark header (name, line, four steps), the Barber and haircut cards, the date and time cards. */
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
        <div className="c-home-hero c-home-hero-plain mx-[calc(50%-50vw)]">
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-[calc(var(--cbar-h)+0.5rem)] pb-5 lg:pb-7">
            <div className="h-11 w-full" />
            <div className={`mt-1 h-10 w-56 max-w-full ${dark}`} />
            <div className={`mt-2.5 h-4 w-52 ${dark}`} />
            <div className="mt-5 grid w-full max-w-xl grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex flex-col items-center gap-2">
                  <div className="size-11 rounded-full bg-white/10 ring-[1.5px] ring-white/20 ring-inset" />
                  <div className={`h-3 w-12 ${dark}`} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="c-book-wide flex flex-col gap-4 pt-6">
          <div className="grid gap-4 md:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="c-card flex flex-col gap-3 p-4">
                <div className={`h-3.5 w-14 ${bar}`} />
                <div className="flex items-center gap-4">
                  <div className={`size-20 shrink-0 ${i === 0 ? "rounded-full" : "rounded-2xl"} bg-raised`} />
                  <div className="flex flex-1 flex-col gap-2">
                    <div className={`h-5 w-32 ${bar}`} />
                    <div className={`h-3.5 w-24 ${bar}`} />
                    <div className="mt-1.5 h-11 w-36 rounded-full bg-raised" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="c-card flex flex-col gap-3 p-4">
              <div className={`h-5 w-36 ${bar}`} />
              <div className="flex gap-2 pt-11">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-[4.5rem] w-14 shrink-0 rounded-[0.875rem] bg-raised motion-safe:animate-pulse" />
                ))}
              </div>
            </div>
            <div className="c-card flex flex-col gap-3 p-4">
              <div className={`h-5 w-36 ${bar}`} />
              <div className="grid grid-cols-3 gap-2 pt-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="h-12 rounded-[0.875rem] bg-raised motion-safe:animate-pulse" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
