import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { ISql, Sql } from "postgres";
import type { Locale } from "@/lib/i18n/dictionaries";
import { normalizeEmail } from "@/lib/email";
import { normalizePhone } from "@/lib/phone";
import type { Accent } from "@/lib/accents";
import { bookingWindow, computeSlots, fitsHours, RULES, type BookingWindowKind, type DayHours, type Interval } from "./availability";
import {
  BookingError,
  forbidden,
  invalid,
  notFound,
  outsideHours,
  outsideWindow,
  pgCode,
  PG_DAY_HAS_BOOKINGS,
  PG_EXCLUSION_VIOLATION,
  PG_FOREIGN_KEY_VIOLATION,
  slotTaken,
} from "./errors";
import { authorizeForBarber, requireOwner, staffRole } from "./access";
import { requirePro, type Plan } from "./plans";
import { manageTokenFor } from "./manage-token";
import { addDays, isLocalDate, localDayRange, MINUTE, timeToMinutes, toLocal, weekdayOf, type LocalDate } from "./time";

export * from "./errors";
export * from "./plans";
export { RULES } from "./availability";
export type { LocalDate } from "./time";

/**
 * The booking engine: the one place that knows the booking rules.
 * Everything else (public page, Barber day view, later the cron job and
 * Stripe webhook) calls these operations. Side effects such as texts,
 * Barber alerts and refunds are written to the `outbox` table in the same
 * transaction; dispatchers send them later.
 */

// ------------------------------------------------------------------ types

export type Actor =
  | { kind: "client"; token: string }
  | { kind: "staff"; userId: string };

export type PaymentMethod = "in_person" | "online";

/** How a Done (arrived) Booking was paid at the Shop; null until recorded. */
export type PaidWith = "cash" | "zelle" | "card";

export type Slot = { startsAt: string; time: string; barberIds: string[] };

export type BookingSummary = {
  id: string;
  shopId: string;
  barberId: string;
  serviceId: string;
  kind: "booking" | "walk_in";
  status: "pending_payment" | "confirmed" | "cancelled" | "arrived" | "no_show";
  startsAt: Date;
  endsAt: Date;
  priceCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: "unpaid" | "paid" | "refunded";
  paidWith: PaidWith | null;
};

type Db = ISql;

type ShopRow = {
  id: string;
  slug: string;
  name: string;
  phone: string | null;
  address: string | null;
  timezone: string;
  cancel_cutoff_minutes: number;
  sms_enabled: boolean;
  status: string;
  payment_account_id: string | null;
  payments_enabled: boolean;
  plan: Plan;
};

/** The public profile columns only the catalog reads (M5). */
type ShopProfileRow = {
  logo_url: string | null;
  cover_url: string | null;
  about_en: string;
  about_es: string;
  tagline_en: string;
  tagline_es: string;
  accent: Accent;
  instagram_url: string | null;
  facebook_url: string | null;
  tiktok_url: string | null;
  youtube_url: string | null;
  contact_email: string | null;
};

/** The Service columns only the catalog reads (Client home cards). */
type ServiceCardRow = { photo_url: string | null; description_en: string; description_es: string };

type ServiceRow = {
  id: string;
  name_en: string;
  name_es: string;
  duration_min: number;
  buffer_min: number;
  active: boolean;
};

type OfferRow = {
  barber_id: string;
  display_name: string;
  sort_order: number;
  price_cents: number;
  duration_override_min: number | null;
  special_price_cents: number | null;
  special_ends_at: Date | null;
};

type BookingRow = {
  id: string;
  shop_id: string;
  barber_id: string;
  service_id: string;
  client_id: string | null;
  kind: "booking" | "walk_in";
  status: "pending_payment" | "confirmed" | "cancelled" | "arrived" | "no_show";
  starts_at: Date;
  ends_at: Date;
  blocked_until: Date;
  price_cents: number;
  payment_method: PaymentMethod;
  payment_status: "unpaid" | "paid" | "refunded";
  paid_with: PaidWith | null;
  client_note: string;
};

/** R14: the Client's note on a Booking is at most this many characters (DB check too). */
export const NOTE_MAX = 200;

/** Trims the Client's note, turns line breaks and tabs into spaces and drops other control characters. */
export function cleanNote(raw: string | undefined | null): string {
  if (!raw) return "";
  return raw
    .replace(/[\t\n\r\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

const toSummary = (b: BookingRow): BookingSummary => ({
  id: b.id,
  shopId: b.shop_id,
  barberId: b.barber_id,
  serviceId: b.service_id,
  kind: b.kind,
  status: b.status,
  startsAt: b.starts_at,
  endsAt: b.ends_at,
  priceCents: b.price_cents,
  paymentMethod: b.payment_method,
  paymentStatus: b.payment_status,
  paidWith: b.paid_with,
});

// ------------------------------------------------------------------ helpers

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const PAID_WITH: readonly PaidWith[] = ["cash", "zelle", "card"];
function assertPaidWith(v: PaidWith | null | undefined) {
  if (v != null && !PAID_WITH.includes(v)) throw invalid("Unknown payment method.");
}

/** Special price applies while the deal has not ended at the moment of booking. */
export function effectivePrice(o: Pick<OfferRow, "price_cents" | "special_price_cents" | "special_ends_at">, now: Date) {
  const special = o.special_price_cents !== null && o.special_ends_at !== null && o.special_ends_at > now;
  return {
    priceCents: special ? o.special_price_cents! : o.price_cents,
    regularPriceCents: o.price_cents,
    specialEndsAt: special ? o.special_ends_at : null,
  };
}

/**
 * Queue writes to one Barber's calendar for the rest of the transaction.
 * Two inserts racing on the exclusion constraint can otherwise deadlock
 * (40P01) instead of failing cleanly with 23P01. Always taken after any
 * Client row lock, so lock order is consistent and cannot cycle.
 */
async function lockBarberCalendar(db: Db, barberId: string) {
  await db`select pg_advisory_xact_lock(hashtextextended(${barberId}, 0))`;
}

/**
 * An online hold whose 10 minutes ran out no longer owns its time, even before the
 * scheduled sweep cancels it. Use inside a `where` on `public.bookings`.
 */
function liveHoldFilter(db: Db, now: Date) {
  return db`and not (status = 'pending_payment' and hold_expires_at <= ${now})`;
}

/**
 * Cancel this Barber's run-out holds that overlap [start, end), so the exclusion
 * constraint doesn't reject a Booking for time that is already free. Call after
 * `lockBarberCalendar`. Same result as the sweep (`releaseExpiredHolds`), except the
 * checkout page is left to expire on its own: a payment that still gets through is
 * refunded automatically (`recordOnlinePayment`).
 */
async function releaseExpiredHoldsFor(db: Db, barberId: string, span: Interval, now: Date) {
  await db`
    update public.bookings
    set status = 'cancelled', cancelled_by = 'system', cancelled_at = ${now}, hold_expires_at = null
    where barber_id = ${barberId} and status = 'pending_payment' and hold_expires_at <= ${now}
      and starts_at < ${span.end} and blocked_until > ${span.start}
  `;
}

async function writeOutbox(db: Db, shopId: string, bookingId: string | null, type: string, payload: Record<string, unknown>) {
  await db`
    insert into public.outbox (shop_id, booking_id, type, payload)
    values (${shopId}, ${bookingId}, ${type}, ${db.json(payload as postgres.JSONValue)})
  `;
}

/**
 * A Booking became real: schedule the reminder, alert the Barber, text the Client (when
 * allowed) and email them (when they left an email). The address itself is looked up
 * again at send time, so the outbox row carries none.
 */
async function announceConfirmed(db: Db, b: BookingRow, textTo: string | null, hasEmail: boolean, now: Date) {
  await scheduleReminder(db, b, now);
  await writeOutbox(db, b.shop_id, b.id, "barber_alert", { event: "created", barberId: b.barber_id });
  if (textTo) await writeOutbox(db, b.shop_id, b.id, "sms_confirmation", { phone: textTo });
  if (hasEmail) await writeOutbox(db, b.shop_id, b.id, "email_confirmation", {});
}

/** Schedule (or reschedule) the 2-hour reminder; skip it when the Booking is less than 2 hours away. */

async function scheduleReminder(db: Db, b: { id: string; shop_id: string; starts_at: Date }, now: Date) {
  const sendAt = new Date(b.starts_at.getTime() - RULES.reminderLeadMin * MINUTE);
  if (sendAt <= now) {
    await db`delete from public.scheduled_messages where booking_id = ${b.id} and kind = 'reminder_2h' and sent_at is null`;
    return;
  }
  await db`
    insert into public.scheduled_messages (shop_id, booking_id, kind, send_at)
    values (${b.shop_id}, ${b.id}, 'reminder_2h', ${sendAt})
    on conflict (booking_id, kind) do update set send_at = excluded.send_at, sent_at = null
  `;
}

/** Client texts and online card payments are Pro (M7): on Free, `sms_enabled` and `payments_enabled` read as false. */
async function loadShop(db: Db, shopId: string): Promise<ShopRow> {
  const [shop] = await db<ShopRow[]>`
    select id, slug, name, phone, address, timezone, cancel_cutoff_minutes, status, payment_account_id, plan,
           (sms_enabled and plan = 'pro') as sms_enabled, (payments_enabled and plan = 'pro') as payments_enabled
    from public.shops where id = ${shopId}
  `;
  if (!shop) throw notFound("Shop");
  if (shop.status !== "active") throw new BookingError("SHOP_UNAVAILABLE", "This shop is not taking bookings.");
  return shop;
}

type Offer = {
  barberId: string;
  displayName: string;
  sortOrder: number;
  durationMin: number;
  bufferMin: number;
  priceCents: number;
  slots: Date[];
  bookingsThatDay: number;
};

/**
 * Everything needed to decide availability for one Service on one local day:
 * which Barbers offer it, their hours, days off, and live Bookings.
 */
async function loadDay(
  db: Db,
  args: {
    shopId: string;
    serviceId: string;
    date: LocalDate;
    barberId?: string;
    excludeBookingId?: string;
    now: Date;
    /** "staff" only after the caller is known to be staff (see `bookingWindow`). */
    window?: BookingWindowKind;
  },
): Promise<{ shop: ShopRow; service: ServiceRow; offers: Offer[] }> {
  const { shopId, serviceId, date, barberId, excludeBookingId, now, window } = args;
  const shop = await loadShop(db, shopId);

  const [service] = await db<ServiceRow[]>`
    select id, name_en, name_es, duration_min, buffer_min, active
    from public.services where id = ${serviceId} and shop_id = ${shopId}
  `;
  if (!service || !service.active) throw notFound("Service");

  const offers = await db<OfferRow[]>`
    select b.id as barber_id, b.display_name, b.sort_order,
           bs.price_cents, bs.duration_override_min, bs.special_price_cents, bs.special_ends_at
    from public.barbers b
    join public.barber_services bs on bs.barber_id = b.id and bs.service_id = ${serviceId}
    where b.shop_id = ${shopId} and b.active
      ${barberId ? db`and b.id = ${barberId}` : db``}
    order by b.sort_order, b.id
  `;
  if (offers.length === 0) return { shop, service, offers: [] };

  const ids = offers.map((o) => o.barber_id);
  const { start: dayStart, end: dayEnd } = localDayRange(date, shop.timezone);

  const [hoursRows, offRows, closedRows, busyRows] = await Promise.all([
    db<{ barber_id: string; start_time: string; end_time: string; break_start: string | null; break_end: string | null }[]>`
      select barber_id, start_time::text, end_time::text, break_start::text, break_end::text
      from public.weekly_hours where barber_id in ${db(ids)} and weekday = ${weekdayOf(date)}
    `,
    db<{ barber_id: string }[]>`
      select barber_id from public.barber_time_off where barber_id in ${db(ids)} and day = ${date}::date
    `,
    db<{ day: string }[]>`
      select day::text from public.shop_closed_days where shop_id = ${shopId} and day = ${date}::date
    `,
    db<{ id: string; barber_id: string; kind: string; starts_at: Date; blocked_until: Date }[]>`
      select id, barber_id, kind, starts_at, blocked_until from public.bookings
      where barber_id in ${db(ids)} and status <> 'cancelled' ${liveHoldFilter(db, now)}
        and starts_at < ${dayEnd} and blocked_until > ${dayStart}
        ${excludeBookingId ? db`and id <> ${excludeBookingId}` : db``}
    `,
  ]);

  const shopClosed = closedRows.length > 0;
  const off = new Set(offRows.map((r) => r.barber_id));

  return {
    shop,
    service,
    offers: offers.map((o) => {
      const h = hoursRows.find((r) => r.barber_id === o.barber_id);
      const hours: DayHours | null = h
        ? {
            start: timeToMinutes(h.start_time),
            end: timeToMinutes(h.end_time),
            breakStart: h.break_start ? timeToMinutes(h.break_start) : null,
            breakEnd: h.break_end ? timeToMinutes(h.break_end) : null,
          }
        : null;
      const mine = busyRows.filter((b) => b.barber_id === o.barber_id);
      const busy: Interval[] = mine.map((b) => ({ start: b.starts_at, end: b.blocked_until }));
      const durationMin = o.duration_override_min ?? service.duration_min;
      return {
        barberId: o.barber_id,
        displayName: o.display_name,
        sortOrder: o.sort_order,
        durationMin,
        bufferMin: service.buffer_min,
        priceCents: effectivePrice(o, now).priceCents,
        bookingsThatDay: mine.filter((b) => b.kind === "booking" && b.starts_at >= dayStart && b.starts_at < dayEnd).length,
        slots: computeSlots({
          date,
          tz: shop.timezone,
          hours,
          dayOff: shopClosed || off.has(o.barber_id),
          durationMin,
          bufferMin: service.buffer_min,
          busy,
          now,
          window,
        }),
      };
    }),
  };
}

/** One Barber's working hours for the weekday of `date`; null when they don't work it. */
async function barberHours(db: Db, barberId: string, date: LocalDate): Promise<DayHours | null> {
  const [h] = await db<{ start_time: string; end_time: string; break_start: string | null; break_end: string | null }[]>`
    select start_time::text, end_time::text, break_start::text, break_end::text
    from public.weekly_hours where barber_id = ${barberId} and weekday = ${weekdayOf(date)}
  `;
  if (!h) return null;
  return {
    start: timeToMinutes(h.start_time),
    end: timeToMinutes(h.end_time),
    breakStart: h.break_start ? timeToMinutes(h.break_start) : null,
    breakEnd: h.break_end ? timeToMinutes(h.break_end) : null,
  };
}


/** How far ahead the Client home looks for a Barber's next free time (PRD R6, R22). */
const NEXT_FREE_DAYS = 14;

/**
 * Each Barber's earliest free start time from `now` within the next 14 local days, for any
 * active Service they offer. Same inputs and slot rules as `loadDay` + `computeSlots`, but the
 * schedule for the whole range is read in four queries; days are then walked in order and a
 * Barber is settled on the first day that has a slot. Barbers with nothing free are absent.
 */
async function nextFreeByBarber(
  db: Db,
  args: {
    shop: { id: string; timezone: string };
    services: { id: string; duration_min: number; buffer_min: number }[];
    offers: { barber_id: string; service_id: string; duration_override_min: number | null }[];
    barberIds: string[];
    now: Date;
  },
): Promise<Map<string, Date>> {
  const { shop, services, offers, now } = args;
  const result = new Map<string, Date>();
  const ids = args.barberIds.filter((id) => offers.some((o) => o.barber_id === id));
  if (ids.length === 0) return result;

  const first = toLocal(now, shop.timezone).date;
  const last = addDays(first, NEXT_FREE_DAYS - 1);
  const rangeStart = localDayRange(first, shop.timezone).start;
  const rangeEnd = localDayRange(last, shop.timezone).end;

  const [hoursRows, offRows, closedRows, busyRows] = await Promise.all([
    db<{ barber_id: string; weekday: number; start_time: string; end_time: string; break_start: string | null; break_end: string | null }[]>`
      select barber_id, weekday, start_time::text, end_time::text, break_start::text, break_end::text
      from public.weekly_hours where barber_id in ${db(ids)}
    `,
    db<{ barber_id: string; day: string }[]>`
      select barber_id, day::text from public.barber_time_off
      where barber_id in ${db(ids)} and day between ${first}::date and ${last}::date
    `,
    db<{ day: string }[]>`
      select day::text from public.shop_closed_days
      where shop_id = ${shop.id} and day between ${first}::date and ${last}::date
    `,
    db<{ barber_id: string; starts_at: Date; blocked_until: Date }[]>`
      select barber_id, starts_at, blocked_until from public.bookings
      where barber_id in ${db(ids)} and status <> 'cancelled' ${liveHoldFilter(db, now)}
        and starts_at < ${rangeEnd} and blocked_until > ${rangeStart}
    `,
  ]);

  const closed = new Set(closedRows.map((r) => r.day));
  const off = new Set(offRows.map((r) => `${r.barber_id}|${r.day}`));
  const serviceById = new Map(services.map((s) => [s.id, s]));

  for (let i = 0; i < NEXT_FREE_DAYS && result.size < ids.length; i++) {
    const date = addDays(first, i);
    const weekday = weekdayOf(date);
    for (const barberId of ids) {
      if (result.has(barberId) || closed.has(date) || off.has(`${barberId}|${date}`)) continue;
      const h = hoursRows.find((r) => r.barber_id === barberId && r.weekday === weekday);
      if (!h) continue;
      const hours: DayHours = {
        start: timeToMinutes(h.start_time),
        end: timeToMinutes(h.end_time),
        breakStart: h.break_start ? timeToMinutes(h.break_start) : null,
        breakEnd: h.break_end ? timeToMinutes(h.break_end) : null,
      };
      const busy: Interval[] = busyRows
        .filter((b) => b.barber_id === barberId)
        .map((b) => ({ start: b.starts_at, end: b.blocked_until }));
      let earliest: Date | null = null;
      for (const o of offers) {
        const service = o.barber_id === barberId ? serviceById.get(o.service_id) : undefined;
        if (!service) continue;
        const [slot] = computeSlots({
          date,
          tz: shop.timezone,
          hours,
          dayOff: false,
          durationMin: o.duration_override_min ?? service.duration_min,
          bufferMin: service.buffer_min,
          busy,
          now,
        });
        if (slot && (!earliest || slot < earliest)) earliest = slot;
      }
      if (earliest) result.set(barberId, earliest);
    }
  }
  return result;
}

function assertDate(date: string): asserts date is LocalDate {
  if (!isLocalDate(date)) throw invalid("Invalid date");
}

// ------------------------------------------------------------------ the engine

export function createBookingEngine(sql: Sql, opts: { manageLinkSecret: string }) {
  /** Shop page data: Services with "from" prices and Barbers with profiles. No business rules here beyond pricing. */
  async function getShopCatalog(slug: string, now: Date) {
    const [shop] = await sql<(ShopRow & ShopProfileRow)[]>`
      select id, slug, name, phone, address, logo_url, cover_url, about_en, about_es,
             tagline_en, tagline_es, accent, instagram_url, facebook_url, tiktok_url, youtube_url, contact_email,
             timezone, cancel_cutoff_minutes, status, payment_account_id, plan, (sms_enabled and plan = 'pro') as sms_enabled, (payments_enabled and plan = 'pro') as payments_enabled
      from public.shops where slug = ${slug} and status = 'active'
    `;
    if (!shop) return null;

    const [services, allBarbers, gallery, offers] = await Promise.all([
      sql<(ServiceRow & ServiceCardRow)[]>`
        select id, name_en, name_es, duration_min, buffer_min, active, photo_url, description_en, description_es
        from public.services
        where shop_id = ${shop.id} and active order by sort_order, name_en
      `,
      sql<{ id: string; display_name: string; bio: string; bio_es: string; instagram: string | null; photo_url: string | null; specialties: string[] }[]>`
        select id, display_name, bio, bio_es, instagram, photo_url, specialties from public.barbers
        where shop_id = ${shop.id} and active order by sort_order, display_name
      `,
      sql<{ barber_id: string; url: string }[]>`
        select g.barber_id, g.url from public.barber_gallery g
        join public.barbers b on b.id = g.barber_id and b.active
        where g.shop_id = ${shop.id} order by g.position
      `,
      sql<(OfferRow & { service_id: string })[]>`
        select bs.barber_id, b.display_name, b.sort_order, bs.service_id, bs.price_cents,
               bs.duration_override_min, bs.special_price_cents, bs.special_ends_at
        from public.barber_services bs join public.barbers b on b.id = bs.barber_id and b.active
        where bs.shop_id = ${shop.id}
      `,
    ]);

    // Only active Services count: an offer of an inactive Service cannot be booked.
    const activeOffers = offers.filter((o) => services.some((s) => s.id === o.service_id));
    // A Barber who offers no active Service can't be booked, so the Shop page doesn't list them
    // (their "Book with" would fall back to any Barber).
    const bookable = new Set(activeOffers.map((o) => o.barber_id));
    const barbers = allBarbers.filter((b) => bookable.has(b.id));
    const nextFree = await nextFreeByBarber(sql, {
      shop,
      services,
      offers: activeOffers,
      barberIds: barbers.map((b) => b.id),
      now,
    });

    return {
      shop: {
        id: shop.id,
        slug: shop.slug,
        name: shop.name,
        phone: shop.phone,
        address: shop.address,
        logoUrl: shop.logo_url,
        coverUrl: shop.cover_url,
        aboutEn: shop.about_en,
        aboutEs: shop.about_es,
        taglineEn: shop.tagline_en,
        taglineEs: shop.tagline_es,
        accent: shop.accent,
        instagramUrl: shop.instagram_url,
        facebookUrl: shop.facebook_url,
        tiktokUrl: shop.tiktok_url,
        youtubeUrl: shop.youtube_url,
        contactEmail: shop.contact_email,
        timezone: shop.timezone,
        cancelCutoffMinutes: shop.cancel_cutoff_minutes,
        /** Free Shops: always false (online card payments are Pro). */
        onlinePayments: shop.payments_enabled,
        /** Free Shops: always false (Client texts are Pro). */
        smsEnabled: shop.sms_enabled,
        plan: shop.plan,
      },
      services: services
        .map((s) => {
          const prices = offers
            .filter((o) => o.service_id === s.id)
            .map((o) => ({ ...effectivePrice(o, now), durationMin: o.duration_override_min ?? s.duration_min }));
          if (prices.length === 0) return null;
          const cheapest = prices.reduce((a, b) => (b.priceCents < a.priceCents ? b : a));
          return {
            id: s.id,
            nameEn: s.name_en,
            nameEs: s.name_es,
            descriptionEn: s.description_en,
            descriptionEs: s.description_es,
            photoUrl: s.photo_url,
            durationMin: s.duration_min,
            fromPriceCents: cheapest.priceCents,
            regularPriceCents: cheapest.regularPriceCents,
            specialEndsAt: cheapest.specialEndsAt?.toISOString() ?? null,
            pricesVary: new Set(prices.map((p) => p.priceCents)).size > 1,
          };
        })
        .filter((s) => s !== null),
      barbers: barbers.map((b) => ({
        id: b.id,
        displayName: b.display_name,
        bio: b.bio,
        bioEs: b.bio_es,
        instagram: b.instagram,
        photoUrl: b.photo_url,
        specialties: b.specialties,
        gallery: gallery.filter((g) => g.barber_id === b.id).map((g) => g.url),
        /** Earliest free start (ISO) in the next 14 local days for any Service this Barber offers, or null. */
        nextFreeAt: nextFree.get(b.id)?.toISOString() ?? null,
        services: Object.fromEntries(
          offers
            .filter((o) => o.barber_id === b.id)
            .map((o) => {
              const p = effectivePrice(o, now);
              return [
                o.service_id,
                {
                  priceCents: p.priceCents,
                  regularPriceCents: p.regularPriceCents,
                  specialEndsAt: p.specialEndsAt?.toISOString() ?? null,
                },
              ];
            }),
        ),
      })),
    };
  }

  /**
   * Free start times for one local day. barberId "any" merges all Barbers who offer the Service.
   * Client window by default. `staffUserId` (from the signed-in session, never from a public
   * request) switches to the staff window after checking that user is staff of this Shop.
   */
  async function getAvailability(args: {
    shopId: string;
    serviceId: string;
    barberId: string | "any";
    date: string;
    now: Date;
    staffUserId?: string;
  }) {
    assertDate(args.date);
    if (args.staffUserId !== undefined && !(await staffRole(sql, args.staffUserId, args.shopId))) throw forbidden();
    const { shop, offers } = await loadDay(sql, {
      shopId: args.shopId,
      serviceId: args.serviceId,
      date: args.date,
      barberId: args.barberId === "any" ? undefined : args.barberId,
      now: args.now,
      window: args.staffUserId !== undefined ? "staff" : "client",
    });

    const byTime = new Map<number, string[]>();
    for (const o of offers) {
      for (const s of o.slots) byTime.set(s.getTime(), [...(byTime.get(s.getTime()) ?? []), o.barberId]);
    }
    const slots: Slot[] = [...byTime.entries()]
      .sort(([a], [b]) => a - b)
      .map(([ms, barberIds]) => {
        const d = new Date(ms);
        return { startsAt: d.toISOString(), time: toLocal(d, shop.timezone).time, barberIds };
      });
    return { date: args.date, timezone: shop.timezone, slots };
  }

  /**
   * Which of these days have at least one free time (the calendar's dots). At most 31 days,
   * checked three at a time so a calendar never holds more than three pooled connections.
   */
  async function getOpenDays(args: {
    shopId: string;
    serviceId: string;
    barberId: string | "any";
    dates: string[];
    now: Date;
    /** As in getAvailability: from the session only. */
    staffUserId?: string;
  }) {
    if (args.dates.length > 31) throw invalid("Too many days");
    args.dates.forEach(assertDate);
    const open = new Set<string>();
    for (let i = 0; i < args.dates.length; i += 3) {
      const batch = args.dates.slice(i, i + 3);
      const results = await Promise.all(batch.map((date) => getAvailability({ ...args, date })));
      results.forEach((r) => r.slots.length > 0 && open.add(r.date));
    }
    return args.dates.filter((d) => open.has(d));
  }

  async function createBooking(args: {
    shopId: string;
    serviceId: string;
    barberId: string | "any";
    startsAt: Date;
    /** `email` is optional: empty or missing means no Client emails for this Booking. */
    client: { name: string; phone: string; email?: string | null };
    paymentMethod: PaymentMethod;
    /** The language the Client booked in; their texts use it. */
    locale?: Locale;
    /** Optional note from the Client (R14). Trimmed, control characters stripped; over 200 characters is rejected. */
    note?: string;
    /**
     * A staff user booking for a Client who called (Bookings → New booking). They must be allowed
     * to book for that Barber; the Client-only gates (blocklist, unpaid limit, pay-online after
     * no-shows) are skipped because the Shop itself is taking the Booking. Never online.
     */
    bookedBy?: string;
    now: Date;
  }): Promise<{ booking: BookingSummary; manageToken: string }> {
    const { shopId, serviceId, startsAt, now } = args;
    const staff = args.bookedBy ?? null;
    if (staff && args.paymentMethod === "online") throw invalid("Staff bookings are paid at the shop.");
    if (args.locale !== undefined && args.locale !== "en" && args.locale !== "es") throw invalid("Unknown language.");
    const note = cleanNote(args.note);
    if (note.length > NOTE_MAX) throw invalid("Please keep the note under 200 characters.");
    const name = args.client.name.trim().replace(/\s+/g, " ");
    if (name.length < 1 || name.length > 80) throw invalid("Please enter your name.");
    const phone = normalizePhone(args.client.phone);
    if (!phone) throw invalid("Please enter a valid phone number.");
    const email = normalizeEmail(args.client.email);
    if (email === "invalid") throw new BookingError("INVALID_EMAIL", "That email doesn't look right.");
    if (Number.isNaN(startsAt.getTime())) throw invalid("Invalid time");

    // Staff booking for a Client get the staff window; `bookedBy` is still checked per Barber below.
    const window: BookingWindowKind = staff ? "staff" : "client";
    const { earliest, latest } = bookingWindow(now, window);
    if (startsAt < earliest || startsAt > latest) throw outsideWindow(!!staff);

    const shop = await loadShop(sql, shopId);
    if (args.paymentMethod === "online") requirePro(shop, "online_payments");
    if (args.paymentMethod === "online" && !shop.payments_enabled) throw invalid("Online payment is not available.");

    const date = toLocal(startsAt, shop.timezone).date;
    const { offers } = await loadDay(sql, {
      shopId,
      serviceId,
      date,
      barberId: args.barberId === "any" ? undefined : args.barberId,
      now,
      window,
    });

    // Barbers free at that exact time. "Any": fewest Bookings that day first, then list order.
    const candidates = offers
      .filter((o) => o.slots.some((s) => s.getTime() === startsAt.getTime()))
      .sort((a, b) => a.bookingsThatDay - b.bookingsThatDay || a.sortOrder - b.sortOrder || a.barberId.localeCompare(b.barberId));
    if (candidates.length === 0) throw slotTaken();

    const online = args.paymentMethod === "online";
    for (const offer of candidates) {
      const id = randomUUID();
      const token = manageTokenFor(id, opts.manageLinkSecret);
      try {
        const booking = await sql.begin(async (tx) => {
          // Upserting the Client row locks it until commit, so two Bookings for one
          // phone are counted one after the other (the unpaid limit cannot be raced).
          // A repeat Client who leaves the email empty keeps the one they gave before.
          const [client] = await tx<{ id: string; blocked: boolean; sms_opt_out: boolean; email: string | null }[]>`
            insert into public.clients (shop_id, name, phone_e164, email) values (${shopId}, ${name}, ${phone}, ${email})
            on conflict (shop_id, phone_e164) do update set name = excluded.name, email = coalesce(excluded.email, public.clients.email)
            returning id, blocked, sms_opt_out, email
          `;
          if (staff) await authorizeForBarber(tx, staff, shopId, offer.barberId);
          if (client.blocked && !staff) {
            throw new BookingError("PHONE_BLOCKED", "This number cannot book online. Please call the shop.");
          }
          const [{ unpaid }] = await tx<{ unpaid: number }[]>`
            select count(*)::int as unpaid from public.bookings
            where client_id = ${client.id} and kind = 'booking' and status in ('confirmed', 'pending_payment')
              and payment_status = 'unpaid' and starts_at > ${now} ${liveHoldFilter(tx, now)}
          `;
          if (unpaid >= 2 && !staff) {
            throw new BookingError("UNPAID_LIMIT", "You already have 2 upcoming unpaid bookings at this shop.");
          }
          if (!online && shop.payments_enabled && !staff) {
            const since = new Date(now.getTime() - RULES.noShowWindowDays * 24 * 60 * MINUTE);
            const [{ missed }] = await tx<{ missed: number }[]>`
              select count(*)::int as missed from public.bookings
              where client_id = ${client.id} and status = 'no_show' and starts_at > ${since} and starts_at <= ${now}
            `;
            if (missed >= RULES.noShowLimit) {
              throw new BookingError("PAY_ONLINE_REQUIRED", "Please pay online to book: this number missed recent visits.");
            }
          }

          const endsAt = new Date(startsAt.getTime() + offer.durationMin * MINUTE);
          const blockedUntil = new Date(endsAt.getTime() + offer.bufferMin * MINUTE);
          await lockBarberCalendar(tx, offer.barberId);
          await releaseExpiredHoldsFor(tx, offer.barberId, { start: startsAt, end: blockedUntil }, now);
          const [b] = await tx<BookingRow[]>`
            insert into public.bookings
              (id, shop_id, barber_id, service_id, client_id, kind, status, hold_expires_at, starts_at, ends_at, blocked_until,
               price_cents, payment_method, manage_token_hash, locale, client_note)
            values
              (${id}, ${shopId}, ${offer.barberId}, ${serviceId}, ${client.id}, 'booking',
               ${online ? "pending_payment" : "confirmed"}, ${online ? new Date(now.getTime() + RULES.paymentHoldMin * MINUTE) : null},
               ${startsAt}, ${endsAt}, ${blockedUntil},
               ${offer.priceCents}, ${args.paymentMethod}, ${hashToken(token)}, ${args.locale ?? "en"}, ${note})
            returning *
          `;

          // An online Booking only holds the time; it is confirmed (and announced) when paid.
          if (!online) await announceConfirmed(tx, b, shop.sms_enabled && !client.sms_opt_out ? phone : null, !!client.email, now);
          return b;
        });
        return { booking: toSummary(booking), manageToken: token };
      } catch (e) {
        if (pgCode(e) === PG_EXCLUSION_VIOLATION) continue; // lost the race for this Barber; try the next one
        throw e;
      }
    }
    throw slotTaken();
  }

  /** Lock the Booking and check the caller may change it. */
  async function lockForChange(tx: Db, actor: Actor, bookingId: string | undefined, now: Date) {
    const rows =
      actor.kind === "client"
        ? await tx<(BookingRow & ShopFields)[]>`
            select b.*, s.cancel_cutoff_minutes, (s.sms_enabled and s.plan = 'pro') as sms_enabled, s.timezone, c.sms_opt_out, c.phone_e164, c.email as client_email
            from public.bookings b
            join public.shops s on s.id = b.shop_id
            left join public.clients c on c.id = b.client_id
            where b.manage_token_hash = ${hashToken(actor.token)}
            for update of b
          `
        : await tx<(BookingRow & ShopFields)[]>`
            select b.*, s.cancel_cutoff_minutes, (s.sms_enabled and s.plan = 'pro') as sms_enabled, s.timezone, c.sms_opt_out, c.phone_e164, c.email as client_email
            from public.bookings b
            join public.shops s on s.id = b.shop_id
            left join public.clients c on c.id = b.client_id
            where b.id = ${bookingId ?? null}
            for update of b
          `;
    const b = rows[0];
    if (!b) throw notFound("Booking");

    let cancelledBy: "client" | "barber" | "owner" = "client";
    if (actor.kind === "staff") {
      const role = await authorizeForBarber(tx, actor.userId, b.shop_id, b.barber_id);
      cancelledBy = role.owner ? "owner" : "barber";
    }
    if (b.status !== "confirmed") throw new BookingError("BOOKING_NOT_ACTIVE", "This booking can no longer be changed.");
    if (actor.kind === "client") {
      const cutoff = new Date(b.starts_at.getTime() - b.cancel_cutoff_minutes * MINUTE);
      if (now > cutoff) {
        throw new BookingError("CUTOFF_PASSED", "It is too late to change this booking online. Please call the shop.");
      }
    }
    return { b, cancelledBy };
  }
  type ShopFields = { cancel_cutoff_minutes: number; sms_enabled: boolean; timezone: string; sms_opt_out: boolean | null; phone_e164: string | null; client_email: string | null };

  async function cancelBooking(args: { actor: Actor; bookingId?: string; now: Date }): Promise<BookingSummary> {
    const { actor, now } = args;
    const row = await sql.begin(async (tx) => {
      const { b, cancelledBy } = await lockForChange(tx, actor, args.bookingId, now);
      const [updated] = await tx<BookingRow[]>`
        update public.bookings set status = 'cancelled', cancelled_by = ${cancelledBy}, cancelled_at = ${now}
        where id = ${b.id} returning *
      `;
      await tx`delete from public.scheduled_messages where booking_id = ${b.id} and sent_at is null`;

      // Client before the cutoff (checked above) or any staff cancel: full automatic refund.
      if (b.payment_status === "paid") {
        await writeOutbox(tx, b.shop_id, b.id, "refund_requested", { amountCents: b.price_cents, reason: `cancelled_by_${cancelledBy}` });
      }
      await writeOutbox(tx, b.shop_id, b.id, "barber_alert", { event: "cancelled", barberId: b.barber_id, by: cancelledBy });
      if (cancelledBy !== "client" && b.sms_enabled && b.phone_e164 && !b.sms_opt_out) {
        await writeOutbox(tx, b.shop_id, b.id, "sms_cancelled", { phone: b.phone_e164 });
      }
      // Unlike the text, the email also goes when the Client cancelled: it is their receipt.
      if (b.client_email) await writeOutbox(tx, b.shop_id, b.id, "email_cancelled", { by: cancelledBy });
      return updated;
    });
    return toSummary(row);
  }

  async function rescheduleBooking(args: { actor: Actor; bookingId?: string; newStartsAt: Date; now: Date }): Promise<BookingSummary> {
    const { actor, newStartsAt, now } = args;
    // Staff are checked in lockForChange (authorizeForBarber) before any slot is used.
    const window: BookingWindowKind = actor.kind === "staff" ? "staff" : "client";
    const { earliest, latest } = bookingWindow(now, window);
    if (newStartsAt < earliest || newStartsAt > latest) throw outsideWindow(actor.kind === "staff");
    try {
      const row = await sql.begin(async (tx) => {
        const { b, cancelledBy } = await lockForChange(tx, actor, args.bookingId, now);
        const { offers } = await loadDay(tx, {
          shopId: b.shop_id,
          serviceId: b.service_id,
          date: toLocal(newStartsAt, b.timezone).date,
          barberId: b.barber_id,
          excludeBookingId: b.id,
          now,
          window,
        });
        const offer = offers[0];
        if (!offer || !offer.slots.some((s) => s.getTime() === newStartsAt.getTime())) throw slotTaken();

        const endsAt = new Date(newStartsAt.getTime() + offer.durationMin * MINUTE);
        const blockedUntil = new Date(endsAt.getTime() + offer.bufferMin * MINUTE);
        await lockBarberCalendar(tx, b.barber_id);
        await releaseExpiredHoldsFor(tx, b.barber_id, { start: newStartsAt, end: blockedUntil }, now);
        // Same Barber, same Service, same price and payment.
        const [updated] = await tx<BookingRow[]>`
          update public.bookings set starts_at = ${newStartsAt}, ends_at = ${endsAt}, blocked_until = ${blockedUntil}
          where id = ${b.id} returning *
        `;
        await scheduleReminder(tx, updated, now);
        await writeOutbox(tx, b.shop_id, b.id, "barber_alert", {
          event: "rescheduled",
          barberId: b.barber_id,
          by: cancelledBy,
          from: b.starts_at.toISOString(),
        });
        if (cancelledBy !== "client" && b.sms_enabled && b.phone_e164 && !b.sms_opt_out) {
          await writeOutbox(tx, b.shop_id, b.id, "sms_rescheduled", { phone: b.phone_e164 });
        }
        if (b.client_email) {
          await writeOutbox(tx, b.shop_id, b.id, "email_rescheduled", { by: cancelledBy, from: b.starts_at.toISOString() });
        }
        return updated;
      });
      return toSummary(row);
    } catch (e) {
      if (pgCode(e) === PG_EXCLUSION_VIOLATION) throw slotTaken();
      throw e;
    }
  }

  /**
   * Staff edit a Booking's details from the calendar: its Service, its Barber, and the
   * Client's name and phone. The time stays put (moving it is `rescheduleBooking`).
   * Only a confirmed Booking (or a Walk-in that was not removed) from today on can be
   * edited. A Walk-in has no Client, so only its Service and Barber change.
   */
  async function editBookingAsStaff(args: {
    userId: string;
    bookingId: string;
    serviceId?: string;
    barberId?: string;
    clientName?: string;
    clientPhone?: string;
    now: Date;
  }): Promise<BookingSummary> {
    const { userId, bookingId, now } = args;
    let name: string | undefined;
    if (args.clientName !== undefined) {
      name = args.clientName.trim().replace(/\s+/g, " ");
      if (name.length < 1 || name.length > 80) throw invalid("Please enter your name.");
    }
    let phone: string | undefined;
    if (args.clientPhone !== undefined) {
      phone = normalizePhone(args.clientPhone) ?? undefined;
      if (!phone) throw invalid("Please enter a valid phone number.");
    }

    try {
      const row = await sql.begin(async (tx) => {
        const [b] = await tx<(BookingRow & ShopFields)[]>`
          select b.*, s.cancel_cutoff_minutes, (s.sms_enabled and s.plan = 'pro') as sms_enabled, s.timezone,
                 c.sms_opt_out, c.phone_e164, c.email as client_email
          from public.bookings b
          join public.shops s on s.id = b.shop_id
          left join public.clients c on c.id = b.client_id
          where b.id = ${bookingId}
          for update of b
        `;
        if (!b) throw notFound("Booking");
        const role = await authorizeForBarber(tx, userId, b.shop_id, b.barber_id);
        const by = role.owner ? "owner" : "barber";

        const isWalkIn = b.kind === "walk_in";
        if (isWalkIn ? b.status === "cancelled" : b.status !== "confirmed") {
          throw new BookingError("BOOKING_NOT_ACTIVE", "This booking can no longer be changed.");
        }
        if (toLocal(b.starts_at, b.timezone).date < toLocal(now, b.timezone).date) {
          throw new BookingError("BOOKING_NOT_ACTIVE", "This booking is in the past.");
        }
        if (isWalkIn && (name !== undefined || phone !== undefined)) throw invalid("A walk-in has no client details.");

        const serviceId = args.serviceId ?? b.service_id;
        const barberId = args.barberId ?? b.barber_id;
        const serviceChanged = serviceId !== b.service_id;
        const barberChanged = barberId !== b.barber_id;
        // A Barber may hand a Booking only to themselves; the Owner to any Barber in the Shop.
        if (barberChanged) await authorizeForBarber(tx, userId, b.shop_id, barberId);

        // Client details first: the Client row lock comes before the calendar lock (see lockBarberCalendar).
        // A `clients` row is one phone in one Shop and is shared by all that Client's Bookings, so:
        // - same phone: rename that row (their other Bookings show the new name too, as when they rebook);
        // - new phone: point this Booking at the Shop's row for that phone, creating it if none exists.
        //   The old row is left alone: it may still hold other Bookings and their history.
        let clientId = b.client_id;
        if (!isWalkIn && (name !== undefined || phone !== undefined)) {
          const [current] = await tx<{ name: string; phone_e164: string }[]>`
            select name, phone_e164 from public.clients where id = ${b.client_id} for update
          `;
          if (!current) throw notFound("Client");
          if (phone === undefined || phone === current.phone_e164) {
            if (name !== undefined && name !== current.name) {
              await tx`update public.clients set name = ${name} where id = ${b.client_id}`;
            }
          } else {
            const [client] = await tx<{ id: string }[]>`
              insert into public.clients (shop_id, name, phone_e164) values (${b.shop_id}, ${name ?? current.name}, ${phone})
              on conflict (shop_id, phone_e164) do update
                set name = ${name !== undefined ? tx`excluded.name` : tx`public.clients.name`}
              returning id
            `;
            clientId = client.id;
          }
        }

        let endsAt = b.ends_at;
        let blockedUntil = b.blocked_until;
        let priceCents = b.price_cents;
        if (serviceChanged || barberChanged) {
          const [offer] = await tx<(OfferRow & { duration_min: number; buffer_min: number })[]>`
            select bs.price_cents, bs.duration_override_min, bs.special_price_cents, bs.special_ends_at,
                   s.duration_min, s.buffer_min
            from public.barber_services bs
            join public.services s on s.id = bs.service_id and s.active
            join public.barbers br on br.id = bs.barber_id and br.active
            where bs.shop_id = ${b.shop_id} and bs.barber_id = ${barberId} and bs.service_id = ${serviceId}
          `;
          if (!offer) throw notFound("Service");
          endsAt = new Date(b.starts_at.getTime() + (offer.duration_override_min ?? offer.duration_min) * MINUTE);
          blockedUntil = new Date(endsAt.getTime() + offer.buffer_min * MINUTE);
          // A Booking paid online keeps the price it was paid at (refunds are always that amount).
          if (b.payment_status === "unpaid") priceCents = effectivePrice(offer, now).priceCents;

          // Staff may edit outside the booking grid (like a Walk-in), but the time must be free:
          // no other live Booking overlaps it and the Barber is not off that day. A Booking must
          // also stay inside the Barber's hours (not into the break, not past closing), as when
          // it was made; a Walk-in may run past closing (the Barber finishes the cut), as in logWalkIn.
          // The exclusion constraint stays the final guard (mapped to SLOT_TAKEN below).
          const date = toLocal(b.starts_at, b.timezone).date;
          if (!isWalkIn) {
            const hours = await barberHours(tx, barberId, date);
            if (!fitsHours(date, b.timezone, hours, { start: b.starts_at, end: blockedUntil })) throw outsideHours();
          }
          await lockBarberCalendar(tx, barberId);
          await releaseExpiredHoldsFor(tx, barberId, { start: b.starts_at, end: blockedUntil }, now);
          const [clash] = await tx`
            select 1 from public.bookings
            where barber_id = ${barberId} and id <> ${b.id} and status <> 'cancelled' ${liveHoldFilter(tx, now)}
              and starts_at < ${blockedUntil} and blocked_until > ${b.starts_at}
            limit 1
          `;
          const [off] = await tx`
            select 1 from public.barber_time_off where barber_id = ${barberId} and day = ${date}::date
            union all
            select 1 from public.shop_closed_days where shop_id = ${b.shop_id} and day = ${date}::date
            limit 1
          `;
          if (clash || off) throw slotTaken();
        }

        const [updated] = await tx<BookingRow[]>`
          update public.bookings
          set service_id = ${serviceId}, barber_id = ${barberId}, client_id = ${clientId},
              ends_at = ${endsAt}, blocked_until = ${blockedUntil}, price_cents = ${priceCents}
          where id = ${b.id} returning *
        `;

        // The start time is unchanged, so the reminder stays as it is. Name or phone edits send nothing.
        // A Walk-in has no Client and its Barber already knows: nothing to send either.
        if (!isWalkIn && (serviceChanged || barberChanged)) {
          if (barberChanged) {
            await writeOutbox(tx, b.shop_id, b.id, "barber_alert", { event: "cancelled", barberId: b.barber_id, by });
            await writeOutbox(tx, b.shop_id, b.id, "barber_alert", { event: "created", barberId });
          }
          // The "rescheduled" text names the Service, Barber and time as they are at send time,
          // so it reads right for this change. The "rescheduled" email says "here is the new time",
          // which would be wrong here, so no email. The text goes to the Client as edited just now.
          const [to] =
            clientId === b.client_id
              ? [{ phone_e164: b.phone_e164, sms_opt_out: b.sms_opt_out }]
              : await tx<{ phone_e164: string; sms_opt_out: boolean }[]>`
                  select phone_e164, sms_opt_out from public.clients where id = ${clientId}
                `;
          if (b.sms_enabled && to?.phone_e164 && !to.sms_opt_out) {
            await writeOutbox(tx, b.shop_id, b.id, "sms_rescheduled", { phone: to.phone_e164 });
          }
        }
        return updated;
      });
      return toSummary(row);
    } catch (e) {
      if (pgCode(e) === PG_EXCLUSION_VIOLATION) throw slotTaken();
      throw e;
    }
  }

  /**
   * A Client who walked in. Blocks the time like a Booking; no grid or notice rules.
   * `client` is optional: with a name and phone the Walk-in is linked to that Client's history.
   */
  async function logWalkIn(args: {
    userId: string;
    shopId: string;
    barberId: string;
    serviceId: string;
    startsAt?: Date;
    client?: { name: string; phone: string } | null;
    now: Date;
  }) {
    const { userId, shopId, barberId, serviceId, now } = args;
    const startsAt = new Date(Math.floor((args.startsAt ?? now).getTime() / MINUTE) * MINUTE);
    let who: { name: string; phone: string } | null = null;
    if (args.client) {
      const name = args.client.name.trim().replace(/\s+/g, " ");
      if (name.length < 1 || name.length > 80) throw invalid("Please enter the client's name.");
      const phone = normalizePhone(args.client.phone);
      if (!phone) throw invalid("Please enter a valid phone number.");
      who = { name, phone };
    }
    try {
      const row = await sql.begin(async (tx) => {
        await authorizeForBarber(tx, userId, shopId, barberId);
        // The Client row is locked before the calendar, the same order as createBooking.
        const clientId = who
          ? (
              await tx<{ id: string }[]>`
                insert into public.clients (shop_id, name, phone_e164) values (${shopId}, ${who.name}, ${who.phone})
                on conflict (shop_id, phone_e164) do update set name = excluded.name
                returning id
              `
            )[0].id
          : null;
        const [offer] = await tx<(OfferRow & { duration_min: number; buffer_min: number })[]>`
          select bs.price_cents, bs.duration_override_min, bs.special_price_cents, bs.special_ends_at,
                 s.duration_min, s.buffer_min
          from public.barber_services bs join public.services s on s.id = bs.service_id
          where bs.shop_id = ${shopId} and bs.barber_id = ${barberId} and bs.service_id = ${serviceId}
        `;
        if (!offer) throw notFound("Service");
        const endsAt = new Date(startsAt.getTime() + (offer.duration_override_min ?? offer.duration_min) * MINUTE);
        const blockedUntil = new Date(endsAt.getTime() + offer.buffer_min * MINUTE);
        await lockBarberCalendar(tx, barberId);
        await releaseExpiredHoldsFor(tx, barberId, { start: startsAt, end: blockedUntil }, now);
        const [b] = await tx<BookingRow[]>`
          insert into public.bookings
            (shop_id, barber_id, service_id, client_id, kind, status, starts_at, ends_at, blocked_until, price_cents, payment_method)
          values
            (${shopId}, ${barberId}, ${serviceId}, ${clientId}, 'walk_in', 'arrived', ${startsAt}, ${endsAt}, ${blockedUntil},
             ${effectivePrice(offer, now).priceCents}, 'in_person')
          returning *
        `;
        return b;
      });
      return toSummary(row);
    } catch (e) {
      if (pgCode(e) === PG_EXCLUSION_VIOLATION) throw slotTaken();
      throw e;
    }
  }

  /**
   * Mark a Booking Done ('arrived') or a no-show. Done records how it was paid: a Booking
   * paid online is always 'card' (the input is ignored); otherwise the method is optional
   * (a quick tap can leave it for later, see setPaidWith). A no-show never has a method.
   */
  async function setAttendance(args: { userId: string; bookingId: string; status: "arrived" | "no_show"; paidWith?: PaidWith | null }) {
    assertPaidWith(args.paidWith);
    return sql.begin(async (tx) => {
      const [b] = await tx<BookingRow[]>`select * from public.bookings where id = ${args.bookingId} for update`;
      if (!b) throw notFound("Booking");
      await authorizeForBarber(tx, args.userId, b.shop_id, b.barber_id);
      if (b.status === "cancelled") throw new BookingError("BOOKING_NOT_ACTIVE", "This booking was cancelled.");
      if (b.status === "pending_payment") throw new BookingError("BOOKING_NOT_ACTIVE", "This booking is still waiting for its payment.");
      const paidWith: PaidWith | null =
        args.status !== "arrived" ? null : b.payment_status === "paid" ? "card" : (args.paidWith ?? null);
      const [updated] = await tx<BookingRow[]>`
        update public.bookings set status = ${args.status}, paid_with = ${paidWith} where id = ${b.id} returning *
      `;
      return toSummary(updated);
    });
  }

  /** Add or change how a Done Booking (or Walk-in) was paid. A Booking paid online stays 'card'. */
  async function setPaidWith(args: { userId: string; bookingId: string; paidWith: PaidWith }) {
    assertPaidWith(args.paidWith);
    return sql.begin(async (tx) => {
      const [b] = await tx<BookingRow[]>`select * from public.bookings where id = ${args.bookingId} for update`;
      if (!b) throw notFound("Booking");
      await authorizeForBarber(tx, args.userId, b.shop_id, b.barber_id);
      if (b.status !== "arrived") throw new BookingError("BOOKING_NOT_ACTIVE", "Only a booking marked done has a payment method.");
      if (b.payment_status === "paid" && args.paidWith !== "card") throw invalid("This booking was paid online by card.");
      const [updated] = await tx<BookingRow[]>`
        update public.bookings set paid_with = ${args.paidWith} where id = ${b.id} returning *
      `;
      return toSummary(updated);
    });
  }

  /** Staff undo: a Booking marked arrived or no-show goes back to confirmed (so a mistaken no-show stops counting). */
  async function undoAttendance(args: { userId: string; bookingId: string }) {
    return sql.begin(async (tx) => {
      const [b] = await tx<BookingRow[]>`select * from public.bookings where id = ${args.bookingId} for update`;
      if (!b) throw notFound("Booking");
      await authorizeForBarber(tx, args.userId, b.shop_id, b.barber_id);
      if (b.kind === "walk_in") throw invalid("A walk-in can only be removed.");
      if (b.status !== "arrived" && b.status !== "no_show") {
        throw new BookingError("BOOKING_NOT_ACTIVE", "This booking is not marked arrived or no-show.");
      }
      await lockBarberCalendar(tx, b.barber_id);
      const [updated] = await tx<BookingRow[]>`
        update public.bookings set status = 'confirmed', paid_with = null where id = ${b.id} returning *
      `;
      return toSummary(updated);
    });
  }

  /**
   * Remove a Walk-in logged by mistake: cancelled by staff, so the time frees up and it
   * leaves the stats. A Walk-in has no Client, so nothing is texted and no outbox row is written.
   */
  async function removeWalkIn(args: { userId: string; bookingId: string; now: Date }) {
    return sql.begin(async (tx) => {
      const [b] = await tx<BookingRow[]>`select * from public.bookings where id = ${args.bookingId} for update`;
      if (!b) throw notFound("Booking");
      const role = await authorizeForBarber(tx, args.userId, b.shop_id, b.barber_id);
      if (b.kind !== "walk_in") throw invalid("Only a walk-in can be removed. Cancel a booking instead.");
      if (b.status === "cancelled") throw new BookingError("BOOKING_NOT_ACTIVE", "This walk-in was already removed.");
      await lockBarberCalendar(tx, b.barber_id);
      const [updated] = await tx<BookingRow[]>`
        update public.bookings
        set status = 'cancelled', cancelled_by = ${role.owner ? "owner" : "barber"}, cancelled_at = ${args.now}, paid_with = null
        where id = ${b.id} returning *
      `;
      return toSummary(updated);
    });
  }

  async function addBarberDayOff(args: { userId: string; shopId: string; barberId: string; date: string }) {
    assertDate(args.date);
    const date = args.date;
    await authorizeForBarber(sql, args.userId, args.shopId, args.barberId);
    try {
      await sql`
        insert into public.barber_time_off (shop_id, barber_id, day) values (${args.shopId}, ${args.barberId}, ${date}::date)
        on conflict do nothing
      `;
    } catch (e) {
      if (pgCode(e) === PG_DAY_HAS_BOOKINGS) throw dayHasBookings(e);
      if (pgCode(e) === PG_FOREIGN_KEY_VIOLATION) throw notFound("Barber"); // deleted meanwhile
      throw e;
    }
  }

  async function addShopClosedDay(args: { userId: string; shopId: string; date: string }) {
    assertDate(args.date);
    const date = args.date;
    await requireOwner(sql, args.userId, args.shopId);
    try {
      await sql`insert into public.shop_closed_days (shop_id, day) values (${args.shopId}, ${date}::date) on conflict do nothing`;
    } catch (e) {
      if (pgCode(e) === PG_DAY_HAS_BOOKINGS) throw dayHasBookings(e);
      throw e;
    }
  }

  /** Booking details for the Client's manage link. */
  async function getBookingByToken(token: string, now: Date) {
    const [b] = await sql<
      (BookingRow & {
        cancel_cutoff_minutes: number;
        timezone: string;
        shop_name: string;
        shop_phone: string | null;
        shop_address: string | null;
        shop_slug: string;
        barber_name: string;
        barber_photo_url: string | null;
        name_en: string;
        name_es: string;
        client_name: string | null;
        accent: Accent;
        cancelled_by: "client" | "barber" | "owner" | "admin" | "system" | null;
        hold_expires_at: Date | null;
      })[]
    >`
      select b.*, s.cancel_cutoff_minutes, s.timezone, s.name as shop_name, s.phone as shop_phone, s.address as shop_address, s.slug as shop_slug, s.accent,
             br.display_name as barber_name, br.photo_url as barber_photo_url, sv.name_en, sv.name_es, c.name as client_name
      from public.bookings b
      join public.shops s on s.id = b.shop_id
      join public.barbers br on br.id = b.barber_id
      join public.services sv on sv.id = b.service_id
      left join public.clients c on c.id = b.client_id
      where b.manage_token_hash = ${hashToken(token)}
    `;
    if (!b) return null;
    const cutoff = new Date(b.starts_at.getTime() - b.cancel_cutoff_minutes * MINUTE);
    return {
      booking: toSummary(b),
      shop: { name: b.shop_name, phone: b.shop_phone, address: b.shop_address, slug: b.shop_slug, timezone: b.timezone, cancelCutoffMinutes: b.cancel_cutoff_minutes },
      barberName: b.barber_name,
      barberPhotoUrl: b.barber_photo_url,
      serviceName: { en: b.name_en, es: b.name_es },
      clientName: b.client_name,
      /** The Client's note from booking (R14); "" when none. */
      clientNote: b.client_note,
      /** The Shop's accent key (R39), for `data-accent` on the page. */
      accent: b.accent,
      /** Who cancelled it; "system" = the payment hold ran out unpaid and the time was released. */
      cancelledBy: b.cancelled_by,
      /** While `pending_payment`: when the 10-minute hold ends. */
      holdExpiresAt: b.hold_expires_at,
      canChange: b.status === "confirmed" && now <= cutoff,
      cutoffAt: cutoff,
    };
  }

  /**
   * The payment for an online Booking arrived (called by the payments module, inside
   * its transaction). A held Booking becomes confirmed; one whose hold already ran out
   * is refunded in full; a repeat changes nothing.
   */
  async function recordOnlinePayment(
    args: { bookingId: string; paymentRef: string; now: Date },
    db: Db = sql,
  ): Promise<"confirmed" | "refunding" | "already_paid"> {
    const [b] = await db<(BookingRow & { sms_enabled: boolean; sms_opt_out: boolean | null; phone_e164: string | null; client_email: string | null })[]>`
      select b.*, (s.sms_enabled and s.plan = 'pro') as sms_enabled, c.sms_opt_out, c.phone_e164, c.email as client_email
      from public.bookings b
      join public.shops s on s.id = b.shop_id
      left join public.clients c on c.id = b.client_id
      where b.id = ${args.bookingId}
      for update of b
    `;
    if (!b) throw notFound("Booking");
    if (b.payment_status !== "unpaid") return "already_paid";

    if (b.status === "pending_payment") {
      const [updated] = await db<BookingRow[]>`
        update public.bookings
        set status = 'confirmed', payment_status = 'paid', payment_ref = ${args.paymentRef}, hold_expires_at = null
        where id = ${b.id} returning *
      `;
      await announceConfirmed(db, updated, b.sms_enabled && b.phone_e164 && !b.sms_opt_out ? b.phone_e164 : null, !!b.client_email, args.now);
      return "confirmed";
    }
    // Paid after the hold was released (or the Booking was otherwise cancelled): give it all back.
    await db`update public.bookings set payment_status = 'paid', payment_ref = ${args.paymentRef} where id = ${b.id}`;
    await writeOutbox(db, b.shop_id, b.id, "refund_requested", { amountCents: b.price_cents, reason: "late_payment" });
    return "refunding";
  }

  /** Scheduled job: cancel online Bookings whose payment hold ran out, freeing the time. */
  async function releaseExpiredHolds(args: { now: Date }): Promise<{ bookingId: string; accountId: string | null; checkoutRef: string | null }[]> {
    const rows = await sql<{ id: string; payment_account_id: string | null; checkout_ref: string | null }[]>`
      update public.bookings b
      set status = 'cancelled', cancelled_by = 'system', cancelled_at = ${args.now}, hold_expires_at = null
      from public.shops s
      where s.id = b.shop_id and b.status = 'pending_payment' and b.hold_expires_at <= ${args.now}
      returning b.id, s.payment_account_id, b.checkout_ref
    `;
    return rows.map((r) => ({ bookingId: r.id, accountId: r.payment_account_id, checkoutRef: r.checkout_ref }));
  }

  return {
    recordOnlinePayment,
    releaseExpiredHolds,
    getShopCatalog,
    getAvailability,
    getOpenDays,
    createBooking,
    cancelBooking,
    rescheduleBooking,
    editBookingAsStaff,
    logWalkIn,
    setAttendance,
    setPaidWith,
    undoAttendance,
    removeWalkIn,
    addBarberDayOff,
    addShopClosedDay,
    getBookingByToken,
  };
}

function dayHasBookings(e: unknown) {
  const detail = typeof e === "object" && e !== null && "detail" in e ? Number((e as { detail: unknown }).detail) : NaN;
  return new BookingError(
    "DAY_HAS_BOOKINGS",
    "There are bookings on that day. Cancel or move them first.",
    Number.isFinite(detail) ? { count: detail } : undefined,
  );
}

export type BookingEngine = ReturnType<typeof createBookingEngine>;
