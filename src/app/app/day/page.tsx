import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatPhone } from "@/lib/phone";
import { formatDay, formatMoney, formatTime, type Dictionary, type Locale } from "@/lib/i18n/dictionaries";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { addDays, isLocalDate, localDayRange, toLocal } from "@/server/booking-engine/time";
import { getStaff } from "../_shell/staff";
import { DayBoard, type DayShow } from "./day-board";
import { DaySkeleton } from "./skeleton";
import { summarizeDay, type DaySummary } from "./summary";
import { BarberFace, CalendarIcon, CardIcon, CashIcon, ChartIcon, CheckIcon, ClockIcon, CloseIcon, ZelleIcon } from "./icons";
import type { DayBarber, DayRow } from "./types";

export const metadata: Metadata = { title: "Day", robots: { index: false } };

/**
 * Today (the Owner: every active Barber, the Owner's own column too when they cut hair). URL
 * state is `?date=YYYY-MM-DD&barber=<id>`; the phone list filters by `barber`, the desktop
 * shows one column per Barber. Row-level security limits every read to what this person may see.
 */
export default function DayPage(props: PageProps<"/app/day">) {
  return (
    <Suspense fallback={<DaySkeleton />}>
      <Day searchParams={props.searchParams} />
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

/** A Booking the Client made online in the last 2 hours gets the red new-Booking dot. */
const NEW_WINDOW_MS = 2 * 60 * 60_000;

function timeParts(iso: string, tz: string, locale: Locale) {
  const parts = new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).formatToParts(new Date(iso));
  const hm = parts.filter((p) => p.type === "hour" || p.type === "minute" || (p.type === "literal" && p.value.includes(":"))).map((p) => p.value).join("");
  const period = parts.find((p) => p.type === "dayPeriod")?.value ?? "";
  return { hm, period };
}

async function Day({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await connection();
  const [{ locale, t }, staff] = await Promise.all([getDictionary(), getStaff()]);
  if (!staff) redirect("/login");
  // The shell shows the "not linked to a Shop" / "Ask your Shop's Owner" view for this case.
  if (!staff.membership) return null;
  const d = t.day;

  const supabase = await createClient();
  const { shopId, timezone: tz } = staff.membership;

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
  const requested = typeof sp.barber === "string" ? sp.barber : undefined;
  const filter = visible.some((b) => b.id === requested) ? requested! : null;

  const nowDate = new Date();
  const now = nowDate.getTime();
  const today = toLocal(nowDate, tz).date;
  const date = typeof sp.date === "string" && isLocalDate(sp.date) ? sp.date : today;
  const isToday = date === today;
  const { start, end } = localDayRange(date, tz);
  const ids = visible.map((b) => b.id);

  const [{ data: bookings, error }, { data: offers }] = ids.length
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
          .returns<
            {
              barber_id: string;
              service_id: string;
              price_cents: number;
              duration_override_min: number | null;
              special_price_cents: number | null;
              special_ends_at: string | null;
              services: { name_en: string; name_es: string; active: boolean; sort_order: number; duration_min: number } | null;
            }[]
          >(),
      ])
    : [{ data: [] as BookingRecord[], error: null }, { data: [] }];

  const name = (s: { name_en: string; name_es: string } | null) => (s ? (locale === "es" ? s.name_es : s.name_en) : "");

  const rows: DayRow[] = (bookings ?? []).map((b) => {
    const s = timeParts(b.starts_at, tz, locale);
    const startMs = new Date(b.starts_at).getTime();
    const endMs = new Date(b.ends_at).getTime();
    return {
      id: b.id,
      barberId: b.barber_id,
      serviceId: b.service_id,
      kind: b.kind,
      status: b.status,
      startMs,
      endMs,
      startHm: s.hm,
      startPeriod: s.period,
      endHm: timeParts(b.ends_at, tz, locale).hm,
      range: `${formatTime(b.starts_at, tz, locale)} – ${formatTime(b.ends_at, tz, locale)}`,
      durationMin: Math.round((endMs - startMs) / 60_000),
      price: formatMoney(b.price_cents),
      priceCents: b.price_cents,
      paid: b.payment_status === "paid",
      paidWith: b.paid_with,
      paidOnline: b.payment_status === "paid",
      client: b.clients?.name ?? null,
      phone: b.clients?.phone_e164 ?? null,
      phoneLabel: b.clients?.phone_e164 ? formatPhone(b.clients.phone_e164) : null,
      service: name(b.services),
      note: b.client_note ?? "",
      isNew: b.kind === "booking" && b.status === "confirmed" && now - new Date(b.created_at).getTime() < NEW_WINDOW_MS,
    };
  });

  // Each chip's "(N bookings)": that Barber's day, cancelled rows left out.
  const barbers: DayBarber[] = visible.map((b, i) => ({
    id: b.id,
    name: b.display_name,
    photoUrl: b.photo_url,
    tone: i % 6,
    count: rows.filter((r) => r.barberId === b.id && r.status !== "cancelled").length,
    services: (offers ?? [])
      .filter((o) => o.barber_id === b.id && o.services?.active)
      .sort((x, y) => (x.services!.sort_order - y.services!.sort_order) || name(x.services).localeCompare(name(y.services)))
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

  // The tiles and the Earned card count the Barber in the filter (every Barber without one).
  const summary = summarizeDay(filter ? rows.filter((r) => r.barberId === filter) : rows);
  const show: DayShow | null = SHOWS.find((s) => s === sp.show) ?? null;
  // The list hides cancelled rows unless the Cancelled tile is on.
  const shown = rows.filter((r) => matchesShow(r, show));

  const href = (day: string, barber: string | null = filter, status: DayShow | null = show) => {
    const q = new URLSearchParams();
    if (day !== today) q.set("date", day);
    if (barber) q.set("barber", barber);
    if (status) q.set("show", status);
    const s = q.toString();
    return s ? `/app/day?${s}` : "/app/day";
  };

  const arrow =
    "press inline-grid h-12 w-12 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  // Today/All · Confirmed · Pending · Cancelled: each tile filters the list (?show=). Blue, green, amber, red.
  const tiles = [
    [null, isToday ? d.today : d.tileAll, summary.total, "oh-blue", CalendarIcon],
    ["confirmed", d.tileConfirmed, summary.confirmed, "oh-green", CheckIcon],
    ["pending", d.tilePending, summary.pending, "oh-amber", ClockIcon],
    ["cancelled", d.tileCancelled, summary.cancelled, "oh-red", CloseIcon],
  ] as const;
  const chip = (on: boolean) => `oh-chip oh-blue press ${on ? "is-on" : ""} ${focus}`;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <div className="flex flex-col gap-3">
        {/* Same header as the Dashboard: the title left, one segmented date pill right. */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-2xl font-semibold tracking-[-0.015em]">{isToday ? d.titleOwner : d.titleBarber}</h1>

          {/* ‹ | Today / the date | ›, hairlines between the segments. */}
          <nav aria-label={t.dayLabel} className="card-depth flex h-14 w-full items-center rounded-full border border-line bg-surface p-1 sm:w-auto sm:min-w-80">
            <Link href={href(addDays(date, -1))} scroll={false} className={arrow} aria-label={d.prev}>
              <Chevron dir="left" />
            </Link>
            <span aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />
            <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-3 text-center leading-tight">
              {isToday && <p className="text-xs font-medium text-muted">{d.today}</p>}
              <p className="text-sm font-semibold whitespace-nowrap" aria-current={isToday ? "date" : undefined}>
                {formatDay(date, locale)}
              </p>
            </div>
            <span aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />
            <Link href={href(addDays(date, 1))} scroll={false} className={arrow} aria-label={d.next}>
              <Chevron dir="right" />
            </Link>
          </nav>
        </div>
        {!isToday && (
          <Link href={href(today)} scroll={false} className="btn-ghost press self-center text-sm sm:self-end">
            {d.backToToday}
          </Link>
        )}

        <nav aria-label={d.statusLabel} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
          {tiles.map(([key, label, count, tone, Icon]) => {
            const on = show === key;
            return (
              <Link
                key={key ?? "all"}
                href={href(date, filter, key)}
                scroll={false}
                aria-current={on ? "true" : undefined}
                data-tile={key ?? "all"}
                className={`oh-tile ${tone} press flex min-h-[4.5rem] min-w-0 items-center gap-3 rounded-2xl px-3.5 py-3 lg:px-4 ${on ? "is-on" : ""} ${focus}`}
              >
                <span aria-hidden="true" className="oh-disc grid size-10 shrink-0 place-items-center rounded-full">
                  <Icon className="size-5" />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-sm font-medium">{label}</span>{" "}
                  <span className="text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums">{count}</span>
                </span>
              </Link>
            );
          })}
        </nav>

        {barbers.length > 1 && (
          <nav aria-label={d.filterLabel} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1.5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
            <Link href={href(date, null)} scroll={false} className={`${chip(!filter)} justify-center px-5`} aria-current={!filter ? "page" : undefined}>
              <span className="font-semibold">{d.all}</span>
            </Link>
            {barbers.map((b) => (
              <Link key={b.id} href={href(date, b.id)} scroll={false} className={`${chip(filter === b.id)} gap-2.5 pr-4 pl-1.5`} aria-current={filter === b.id ? "page" : undefined}>
                <BarberFace name={b.name} photoUrl={b.photoUrl} className="size-10 text-sm" />
                <span className="flex flex-col text-left leading-tight">
                  <span className="font-semibold">{b.name}</span>{" "}
                  <span className="text-sm text-muted tabular-nums">{d.barberBookings(b.count)}</span>
                </span>
              </Link>
            ))}
          </nav>
        )}
      </div>

      <DayBoard
        key={date}
        locale={locale}
        shopId={shopId}
        shopName={shop?.name ?? staff.membership.shopName}
        bookingPath={shop ? `/b/${shop.slug}` : null}
        smsEnabled={(shop?.sms_enabled && shop.plan === "pro") ?? false}
        timezone={tz}
        barbers={barbers}
        filter={filter}
        rows={shown}
        show={show}
        isToday={isToday}
        serverNow={now}
        loadFailed={Boolean(error)}
        summary={
          staff.membership.role === "owner" ? (
            <DaySummaryCard summary={summary} label={isToday ? d.earnedToday : d.earnedOn(formatDay(date, locale))} d={d} />
          ) : null
        }
      />
    </div>
  );
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const SHOWS = ["confirmed", "pending", "cancelled"] as const satisfies readonly DayShow[];

/** Which rows a tile lists; the counts in `summarizeDay` use the same split (Confirmed includes Done). */
function matchesShow(r: DayRow, show: DayShow | null): boolean {
  if (show === "confirmed") return r.status === "confirmed" || r.status === "arrived";
  if (show === "pending") return r.status === "pending_payment";
  if (show === "cancelled") return r.status === "cancelled";
  return r.status !== "cancelled";
}

/**
 * The Owner's money for the day (the reference's "Day summary"): the green total, then
 * Cash · Zelle · Card with their icons, and what still needs a method. Reports opens the Dashboard.
 */
function DaySummaryCard({ summary, label, d }: { summary: DaySummary; label: string; d: Dictionary["day"] }) {
  const { earned, doneWithoutMethod } = summary;
  return (
    <section aria-labelledby="earned-title" className="card-depth flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-4 lg:px-5" data-testid="earned">
      <div className="flex items-center justify-between gap-3">
        <h2 id="earned-title" className="flex min-w-0 items-center gap-3 text-lg font-semibold">
          <span aria-hidden="true" className="oh-green oh-disc grid size-10 shrink-0 place-items-center rounded-full">
            <ChartIcon className="size-5" />
          </span>
          <span className="truncate">{d.daySummary}</span>
        </h2>
        <Link href="/app/dashboard" className={`-my-2 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-medium text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-ink ${focus}`}>
          {d.reports}
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] sm:items-center">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="truncate text-sm font-medium text-muted">{label}</p>
          <p className="oh-green oh-ink text-4xl leading-none font-semibold tracking-[-0.025em] tabular-nums" data-testid="earned-total">
            {formatMoney(earned.totalCents)}
          </p>
        </div>
        <dl className="flex flex-col border-t border-line pt-1 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
          {(
            [
              ["cash", d.cash, earned.cash, CashIcon],
              ["zelle", d.zelle, earned.zelle, ZelleIcon],
              ["card", d.card, earned.card, CardIcon],
            ] as const
          ).map(([key, name, cents, Icon]) => (
            <div key={key} className="flex min-h-10 items-center gap-3" data-testid={`earned-${key}`}>
              <Icon className="size-5 shrink-0 text-muted" />
              <dt className="min-w-0 flex-1 truncate text-sm text-muted">{name}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(cents)}</dd>
            </div>
          ))}
        </dl>
      </div>
      {doneWithoutMethod > 0 && <p className="text-sm text-muted">{d.doneWithoutMethod(doneWithoutMethod)}</p>}
    </section>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
      <path d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
