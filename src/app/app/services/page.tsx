import type { Metadata } from "next";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { toLocal } from "@/server/booking-engine/time";
import { RowsSkeleton } from "../_shell/skeleton";
import { ownerContext } from "../settings/_owner";
import { ServicesView, type BarberOption, type HaircutItem } from "./services-view";

export const metadata: Metadata = { title: "Services", robots: { index: false } };

/**
 * The Services tab (Owner only; PRD simplified flow → Services): a Haircuts | Offers switch.
 * Haircuts lists every Service with its photo, length and one Shop price (or "from $X" while
 * Barbers' own prices differ), the shown ones in the order Clients see them and the hidden ones
 * below. One sheet adds or edits a haircut, its price for every Barber and who does it.
 * Offers lists the live special prices (one per haircut, set for every Barber who does it) and
 * sets or ends them.
 */
export default function ServicesPage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={5} />}>
        <Services />
      </Suspense>
    </div>
  );
}

type ServiceRow = {
  id: string;
  name_en: string;
  name_es: string;
  duration_min: number;
  buffer_min: number;
  active: boolean;
  photo_url: string | null;
  description_en: string;
  description_es: string;
};
type OfferRow = {
  barber_id: string;
  service_id: string;
  price_cents: number;
  special_price_cents: number | null;
  special_ends_at: string | null;
};
type BarberRow = { id: string; display_name: string; photo_url: string | null };

async function Services() {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { membership, t, locale } = ctx;
  const s = t.servicesTab;
  const supabase = await createClient();

  const [services, offers, barbers, shop] = await Promise.all([
    supabase
      .from("services")
      .select("id, name_en, name_es, duration_min, buffer_min, active, photo_url, description_en, description_es")
      .eq("shop_id", membership.shopId)
      .order("sort_order")
      .order("name_en")
      .order("id")
      .returns<ServiceRow[]>(),
    supabase
      .from("barber_services")
      .select("barber_id, service_id, price_cents, special_price_cents, special_ends_at")
      .eq("shop_id", membership.shopId)
      .returns<OfferRow[]>(),
    supabase
      .from("barbers")
      .select("id, display_name, photo_url")
      .eq("shop_id", membership.shopId)
      .eq("active", true)
      .order("sort_order")
      .order("display_name")
      .returns<BarberRow[]>(),
    supabase.from("shops").select("timezone").eq("id", membership.shopId).maybeSingle<{ timezone: string }>(),
  ]);
  if (services.error || offers.error || barbers.error || shop.error) throw new Error("Couldn't load the Services");

  const tz = shop.data?.timezone ?? "America/New_York";
  const now = new Date();
  const today = toLocal(now, tz).date;
  const activeBarbers = new Set((barbers.data ?? []).map((b) => b.id));
  const items: HaircutItem[] = (services.data ?? []).map((r) => {
    const prices: Record<string, number> = {};
    const specials: Record<string, { cents: number; endsOn: string }> = {};
    for (const o of offers.data ?? []) {
      // Only active Barbers count: an inactive one isn't bookable and has no switch here.
      if (o.service_id !== r.id || !activeBarbers.has(o.barber_id)) continue;
      prices[o.barber_id] = o.price_cents;
      // A special still running; its last day is the day before the stored next-midnight end.
      const ends = o.special_ends_at ? new Date(o.special_ends_at) : null;
      if (o.special_price_cents !== null && ends && ends > now) {
        specials[o.barber_id] = { cents: o.special_price_cents, endsOn: toLocal(new Date(ends.getTime() - 1), tz).date };
      }
    }
    return {
      id: r.id,
      nameEn: r.name_en,
      // The engine stores the English name when Spanish is left empty; show the field empty then.
      nameEs: r.name_es === r.name_en ? "" : r.name_es,
      descriptionEn: r.description_en,
      descriptionEs: r.description_es,
      photoUrl: r.photo_url,
      durationMin: r.duration_min,
      bufferMin: r.buffer_min,
      active: r.active,
      prices,
      specials,
    };
  });
  const barberOptions: BarberOption[] = (barbers.data ?? []).map((b) => ({ id: b.id, name: b.display_name, photoUrl: b.photo_url }));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-[-0.015em]">{s.title}</h1>
      <ServicesView shopId={membership.shopId} locale={locale} items={items} barbers={barberOptions} today={today} />
    </div>
  );
}
