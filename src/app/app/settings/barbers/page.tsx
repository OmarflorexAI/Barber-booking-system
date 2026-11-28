import type { Metadata } from "next";
import { Suspense } from "react";
import { formatMoney } from "@/lib/i18n/dictionaries";
import { createClient } from "@/lib/supabase/server";
import { RowsSkeleton } from "../../_shell/skeleton";
import { BackToSettings } from "../_back";
import { ownerContext } from "../_owner";
import { BarberList, type BarberItem } from "./barber-list";

export const metadata: Metadata = { title: "Barbers", robots: { index: false } };

/**
 * Barbers (Owner only, opened from the Profile tab): each Barber with photo or initials, their
 * Services and prices and gallery thumbnails. Add, Delete and the Barber's own page (photo, bio,
 * specialties, hours) all start from this list.
 */
export default function BarbersPage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Suspense fallback={<RowsSkeleton rows={6} />}>
        <Barbers />
      </Suspense>
    </div>
  );
}

const MAX_BARBERS = 6;

type ServiceRow = { id: string; name_en: string; name_es: string };
type OfferRow = { barber_id: string; service_id: string; price_cents: number; special_price_cents: number | null; special_ends_at: string | null };

async function Barbers() {
  const ctx = await ownerContext();
  if (!ctx) return null;
  const { staff, membership, t, locale } = ctx;
  const { shopId } = membership;

  const supabase = await createClient();
  const [shopRes, barbers, services, offers, hours, gallery] = await Promise.all([
    supabase.from("shops").select("sms_enabled, plan").eq("id", shopId).single<{ sms_enabled: boolean; plan: string }>(),
    supabase
      .from("barbers")
      .select("id, display_name, photo_url")
      .eq("shop_id", shopId)
      .eq("active", true)
      .order("sort_order")
      .order("created_at")
      .order("id")
      .returns<{ id: string; display_name: string; photo_url: string | null }[]>(),
    supabase
      .from("services")
      .select("id, name_en, name_es")
      .eq("shop_id", shopId)
      .eq("active", true)
      .order("sort_order")
      .order("name_en")
      .order("id")
      .returns<ServiceRow[]>(),
    supabase
      .from("barber_services")
      .select("barber_id, service_id, price_cents, special_price_cents, special_ends_at")
      .eq("shop_id", shopId)
      .returns<OfferRow[]>(),
    supabase.from("weekly_hours").select("barber_id").eq("shop_id", shopId).returns<{ barber_id: string }[]>(),
    supabase
      .from("barber_gallery")
      .select("barber_id, url, position")
      .eq("shop_id", shopId)
      .order("position")
      .returns<{ barber_id: string; url: string; position: number }[]>(),
  ]);
  const shop = shopRes.data;
  if (!shop || barbers.error || services.error || offers.error || hours.error || gallery.error) throw new Error("Couldn't load the Barbers");

  const now = new Date().getTime();
  const serviceList = services.data ?? [];
  const serviceIds = new Set(serviceList.map((x) => x.id));
  const activeBarbers = new Set((barbers.data ?? []).map((b) => b.id));
  // Only active Services offered by active Barbers count.
  const liveOffers = (offers.data ?? []).filter((o) => serviceIds.has(o.service_id) && activeBarbers.has(o.barber_id));
  const special = (o: OfferRow) =>
    o.special_price_cents !== null && o.special_ends_at !== null && Date.parse(o.special_ends_at) > now ? o.special_price_cents : null;
  const serviceName = (x: ServiceRow) => (locale === "es" && x.name_es ? x.name_es : x.name_en);

  const working = new Set((hours.data ?? []).map((h) => h.barber_id));
  const ownId = staff.barber?.id ?? null;
  const items: BarberItem[] = (barbers.data ?? []).map((b) => {
    const mine = liveOffers.filter((o) => o.barber_id === b.id);
    const summary = serviceList
      .map((x) => {
        const o = mine.find((m) => m.service_id === x.id);
        return o ? `${serviceName(x)} ${formatMoney(special(o) ?? o.price_cents)}` : null;
      })
      .filter(Boolean)
      .join(" · ");
    return {
      id: b.id,
      name: b.display_name,
      photoUrl: b.photo_url,
      isYou: b.id === ownId,
      bookable: mine.length > 0 && working.has(b.id),
      summary,
      thumbs: (gallery.data ?? []).filter((g) => g.barber_id === b.id).map((g) => g.url),
    };
  });
  const barberText = t.settings.barbers;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <BackToSettings label={t.settings.back} />
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-[-0.015em]">{t.shopTab.barbersTitle}</h1>
          <p className="shrink-0 font-mono text-sm text-muted tabular-nums" data-testid="barber-count">
            <span aria-hidden="true">{barberText.count(items.length)}</span>
            <span className="sr-only">{barberText.countLabel(items.length)}</span>
          </p>
        </div>
      </div>
      <BarberList
        shopId={shopId}
        locale={locale}
        timezone={membership.timezone}
        smsEnabled={shop.sms_enabled && shop.plan === "pro"}
        full={items.length >= MAX_BARBERS}
        items={items}
      />
    </div>
  );
}
