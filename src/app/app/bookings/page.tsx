import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDay, formatMoney, formatTime, type Locale } from "@/lib/i18n/dictionaries";
import { getDictionary } from "@/lib/i18n/server";
import { formatPhone } from "@/lib/phone";
import { createClient } from "@/lib/supabase/server";
import { getSql } from "@/server/db";
import { isLocalDate, localDayRange, toLocal } from "@/server/booking-engine/time";
import { getStaff } from "../_shell/staff";
import { DayBoard } from "../day/day-board";
import { DaySkeleton } from "../day/skeleton";
import type { DayBarber, DayRow } from "../day/types";
import { MonthCalendar, monthBounds } from "./calendar";
import { NewBooking, type NewBookingBarber } from "./new-booking";

export const metadata: Metadata = { title: "Bookings", robots: { index: false } };

/**
 * Bookings (the Owner): a month calendar for any day (`?date=YYYY-MM-DD`, America/New_York or
 * the Shop's zone), that day's Bookings for every Barber with the same rows and actions as Home,
 * and + New booking for calls and Walk-ins. The engine does every write.
 */
export default function BookingsPage(props: PageProps<"/app/bookings">) {
  return (
    <Suspense fallback={<DaySkeleton />}>
      <Bookings searchParams={props.searchParams} />
    </Suspense>
  );
}

type BookingRecord = {
  id: string;
  barber_id: string;
  service_id: string;
  kind: "booking" | "walk_in";
  status: DayRow["status"];
  starts_at: string;
  ends_at: string;
  created_at: string;
  price_cents: number;
  payment_status: "unpaid" | "paid" | "refunded";
  paid_with: DayRow["paidWith"];
  client_note: string;
  clients: { name: string; phone_e164: string } | null;
  services: { name_en: string; name_es: string } | null;
};

type OfferRecord = {
  barber_id: string;
  service_id: string;
  price_cents: number;
  duration_override_min: number | null;
  special_price_cents: number | null;
  special_ends_at: string | null;
  services: { name_en: string; name_es: string; active: boolean; sort_order: number; duration_min: number } | null;
};

/** Same window as Home: a Booking the Client made online in the last 2 hours gets the new dot. */
const NEW_WINDOW_MS = 2 * 60 * 60_000;

function timeParts(iso: string, tz: string, locale: Locale) {
  const parts = new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).formatToParts(new Date(iso));
  const hm = parts.filter((p) => p.type === "hour" || p.type === "minute" || (p.type === "literal" && p.value.includes(":"))).map((p) => p.value).join("");
  const period = parts.find((p) => p.type === "dayPeriod")?.value ?? "";
  return { hm, period };
}

async function Bookings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await connection();
  const [{ locale, t }, staff] = await Promise.all([getDictionary(), getStaff()]);
  if (!staff) redirect("/login");
  if (!staff.membership) return null;
  const b = t.bookingsTab;

  const supabase = await createClient();
  const { shopId, timezone: tz } = staff.membership;

  const nowDate = new Date();
  const now = nowDate.getTime();
  const today = toLocal(nowDate, tz).date;
  const date = typeof sp.date === "string" && isLocalDate(sp.date) ? sp.date : today;
  const { start, end } = localDayRange(date, tz);
  const month = monthBounds(date.slice(0, 7));
  const monthStart = localDayRange(month.first, tz).start;
  const monthEnd = localDayRange(month.next, tz).start;

  const [{ data: shop }, { data: barberRows }] = await Promise.all([
    supabase.from("shops").select("name, slug, sms_enabled, plan").eq("id", shopId).maybeSingle<{ name: string; slug: string; sms_enabled: boolean; plan: string }>(),
    supabase
      .from("barbers")
      .select("id, display_name, photo_url")
      .eq("shop_id", shopId)
      .eq("active", true)
      .order("sort_order")
      .order("id")
      .returns<{ id: string; display_name: string; photo_url: string | null }[]>(),
  ]);
  const visible = barberRows ?? [];
  const ids = visible.map((x) => x.id);

  const sql = getSql();
  const [{ data: bookings, error }, { data: offers }, monthRows] = ids.length
    ? await Promise.all([
        supabase
          .from("bookings")
          .select("id, barber_id, service_id, kind, status, starts_at, ends_at, created_at, price_cents, payment_status, paid_with, client_note, clients(name, phone_e164), services(name_en, name_es)")
          .in("barber_id", ids)
          .gte("starts_at", start.toISOString())
          .lt("starts_at", end.toISOString())
          .order("starts_at")
          .returns<BookingRecord[]>(),
        supabase
          .from("barber_services")
          .select("barber_id, service_id, price_cents, duration_override_min, special_price_cents, special_ends_at, services(name_en, name_es, active, sort_order, duration_min)")
          .in("barber_id", ids)
          .returns<OfferRecord[]>(),
        // The calendar's dots: Bookings per local day of the month on show (cancelled left out).
        sql<{ d: string; n: number }[]>`
          select to_char(starts_at at time zone ${tz}, 'YYYY-MM-DD') as d, count(*)::int as n
          from public.bookings
          where shop_id = ${shopId} and barber_id in ${sql(ids)} and status <> 'cancelled'
            and starts_at >= ${monthStart} and starts_at < ${monthEnd}
          group by 1
        `.catch((e: unknown) => {
          console.error("bookings month counts failed", e);
          return [] as { d: string; n: number }[];
        }),
      ])
    : [{ data: [] as BookingRecord[], error: null }, { data: [] as OfferRecord[] }, [] as { d: string; n: number }[]];

  const name = (s: { name_en: string; name_es: string } | null) => (s ? (locale === "es" ? s.name_es : s.name_en) : "");

  const rows: DayRow[] = (bookings ?? []).map((r) => {
    const s = timeParts(r.starts_at, tz, locale);
    const startMs = new Date(r.starts_at).getTime();
    const endMs = new Date(r.ends_at).getTime();
    return {
      id: r.id,
      barberId: r.barber_id,
      serviceId: r.service_id,
      kind: r.kind,
      status: r.status,
      startMs,
      endMs,
      startHm: s.hm,
      startPeriod: s.period,
      endHm: timeParts(r.ends_at, tz, locale).hm,
      range: `${formatTime(r.starts_at, tz, locale)} – ${formatTime(r.ends_at, tz, locale)}`,
      durationMin: Math.round((endMs - startMs) / 60_000),
      price: formatMoney(r.price_cents),
      priceCents: r.price_cents,
      paid: r.payment_status === "paid",
      paidWith: r.paid_with,
      paidOnline: r.payment_status === "paid",
      client: r.clients?.name ?? null,
      phone: r.clients?.phone_e164 ?? null,
      phoneLabel: r.clients?.phone_e164 ? formatPhone(r.clients.phone_e164) : null,
      service: name(r.services),
      note: r.client_note ?? "",
      isNew: r.kind === "booking" && r.status === "confirmed" && now - new Date(r.created_at).getTime() < NEW_WINDOW_MS,
    };
  });

  const barbers: DayBarber[] = visible.map((x, i) => ({
    id: x.id,
    name: x.display_name,
    photoUrl: x.photo_url,
    tone: i % 6,
    count: rows.filter((r) => r.barberId === x.id && r.status !== "cancelled").length,
    services: (offers ?? [])
      .filter((o) => o.barber_id === x.id && o.services?.active)
      .sort((p, q) => (p.services!.sort_order - q.services!.sort_order) || name(p.services).localeCompare(name(q.services)))
      .map((o) => {
        const special = o.special_price_cents !== null && o.special_ends_at !== null && new Date(o.special_ends_at).getTime() > now;
        return {
          id: o.service_id,
          name: name(o.services),
          durationMin: o.duration_override_min ?? o.services!.duration_min,
          price: formatMoney(special ? o.special_price_cents! : o.price_cents),
        };
      }),
  }));
  const bookable: NewBookingBarber[] = barbers.filter((x) => x.services.length > 0).map((x) => ({ id: x.id, name: x.name, services: x.services }));

  const counts = new Map(monthRows.map((r) => [r.d, r.n]));
  const shown = rows.filter((r) => r.status !== "cancelled");
  const href = (d: string) => (d === today ? "/app/bookings" : `/app/bookings?date=${d}`);
  const smsEnabled = !!shop?.sms_enabled && shop.plan === "pro";

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-[-0.015em]">{b.title}</h1>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="lg:sticky lg:top-4">
          <MonthCalendar locale={locale} date={date} today={today} counts={counts} href={href} />
        </div>

        <section aria-labelledby="bookings-day" className="flex min-w-0 flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="bookings-day" className="text-lg font-semibold tracking-tight">
              {date === today ? `${b.today} · ${formatDay(date, locale)}` : formatDay(date, locale)}
            </h2>
            <p className="shrink-0 text-sm text-muted tabular-nums" data-testid="day-count">
              {b.dayCount(shown.length)}
            </p>
          </div>
          {/* Home's board, without its own walk-in button: + New booking below does both. */}
          <DayBoard
            key={date}
            locale={locale}
            shopId={shopId}
            shopName={shop?.name ?? ""}
            bookingPath={shop ? `/b/${shop.slug}` : null}
            smsEnabled={smsEnabled}
            timezone={tz}
            barbers={barbers}
            filter={null}
            rows={shown}
            show={null}
            isToday={false}
            serverNow={now}
            loadFailed={!!error}
          />
        </section>
      </div>

      <NewBooking locale={locale} shopId={shopId} timezone={tz} date={date} today={today} smsEnabled={smsEnabled} barbers={bookable} />
    </div>
  );
}
