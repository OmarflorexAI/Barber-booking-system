import type { Sql } from "postgres";
import { normalizePhone } from "@/lib/phone";
import { normalizeInstagram } from "@/lib/instagram";
import { normalizeEmail } from "@/lib/email";
import { RULES } from "@/server/booking-engine";
import { authorizeForBarber, requireBarberInShop, requireOwner, requireServiceInShop } from "@/server/booking-engine/access";
import {
  BookingError,
  barberHasBookings,
  barberLimit,
  forbidden,
  invalid,
  notFound,
  ownBarber,
  PG_BARBER_LIMIT,
  PG_FOREIGN_KEY_VIOLATION,
  pgCode,
} from "@/server/booking-engine/errors";
import { addDays, isLocalDate, localDayRange, toLocal } from "@/server/booking-engine/time";

export { normalizeInstagram };

export const MAX_ACTIVE_BARBERS = 6;

type ShopActor = { userId: string; shopId: string };

export type ShopProfile = {
  slug: string;
  name: string;
  phone: string | null;
  address: string | null;
  aboutEn: string;
  aboutEs: string;
  logoUrl: string | null;
  coverUrl: string | null;
};

export type DayHours = { weekday: number; start: string; end: string; breakStart?: string | null; breakEnd?: string | null };

/** "HH:MM" on the 15-minute grid, as minutes after midnight; null when malformed. */
function gridMinutes(t: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t ?? "");
  if (!m) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return min % 15 === 0 ? min : null;
}

/** Validate a week of hours (each weekday once, 15-minute grid, break inside the day). */
export function checkWeek(days: DayHours[]) {
  const seen = new Set<number>();
  for (const d of days) {
    if (!Number.isInteger(d.weekday) || d.weekday < 0 || d.weekday > 6 || seen.has(d.weekday)) {
      throw invalid("Each weekday (0 = Sunday ... 6 = Saturday) may appear once.");
    }
    seen.add(d.weekday);
    const start = gridMinutes(d.start);
    const end = gridMinutes(d.end);
    if (start === null || end === null || start >= end) throw invalid("Hours must be HH:MM on the 15-minute grid, start before end.");
    const hasBreak = !!d.breakStart || !!d.breakEnd;
    if (hasBreak) {
      const bs = gridMinutes(d.breakStart);
      const be = gridMinutes(d.breakEnd);
      if (bs === null || be === null || !(start < bs && bs < be && be < end)) {
        throw invalid("A break must sit inside the working hours, on the 15-minute grid.");
      }
    }
  }
}

const MAX_GALLERY = 6;

/** Photos are shown on the public page, so only plain https links are accepted. */
function httpsUrl(u: string): boolean {
  try {
    return new URL(u).protocol === "https:" && u.length <= 500;
  } catch {
    return false;
  }
}

function phoneOrThrow(raw: string): string {
  const phone = normalizePhone(raw);
  if (!phone) throw invalid("That phone number doesn't look right.");
  return phone;
}

/** An optional phone: blank means none; anything else must normalize. */
function optionalPhone(raw: string | null | undefined): string | null {
  return raw?.trim() ? phoneOrThrow(raw) : null;
}

function dateOrThrow(date: string): string {
  if (!isLocalDate(date)) throw invalid("Date must be YYYY-MM-DD.");
  return date;
}

const isCents = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1_000_000;
const onGrid = (min: number) => Number.isInteger(min) && min > 0 && min % 15 === 0 && min <= 480;

/**
 * Owner tools (B5): everything an Owner changes about their Shop, and the few
 * things a Barber may change about themselves. Runs as the database owner, so
 * every operation checks the caller's role first. Booking rules stay in the engine;
 * numbers and the client export live in reporting.
 */
export function createShopAdmin(sql: Sql) {
  /** A new Barber needs only a name (Q34); photo and phone are optional. Owner only. */
  async function addBarber(
    args: ShopActor & { displayName: string; photoUrl?: string | null; phone?: string | null },
  ): Promise<{ barberId: string }> {
    await requireOwner(sql, args.userId, args.shopId);
    const displayName = args.displayName.trim();
    if (!displayName || displayName.length > 60) throw invalid("Name is required (max 60 characters).");
    const photoUrl = args.photoUrl || null;
    if (photoUrl !== null && !httpsUrl(photoUrl)) throw invalid("Photo must be an https link.");
    const phone = optionalPhone(args.phone);
    try {
      const [b] = await sql<{ id: string }[]>`
        insert into public.barbers (shop_id, display_name, photo_url, phone_e164, sort_order)
        values (
          ${args.shopId}, ${displayName}, ${photoUrl}, ${phone},
          (select coalesce(max(sort_order) + 1, 0) from public.barbers where shop_id = ${args.shopId})
        )
        returning id
      `;
      return { barberId: b.id };
    } catch (e) {
      if (pgCode(e) === PG_BARBER_LIMIT) throw barberLimit(MAX_ACTIVE_BARBERS);
      throw e;
    }
  }

  /**
   * Delete a Barber for good (Q8, Q9, Q16): profile, prices, hours, days off, gallery
   * and their PAST Bookings go with the row (FK cascades). Refused while they still have
   * upcoming Bookings (the Owner moves or cancels those first, so Clients get texted), and
   * for the Owner's own Barber profile (Q20). A tied 'barber' login loses Shop access.
   * Returns what lives outside the database, for the caller to clean up (see src/server/team.ts).
   */
  async function deleteBarber(
    args: ShopActor & { barberId: string; now: Date },
  ): Promise<{ photoUrls: string[]; loginUserId: string | null }> {
    await requireOwner(sql, args.userId, args.shopId);
    return sql.begin(async (tx) => {
      // Same lock the engine takes before writing this Barber's calendar, so no Booking sneaks in.
      await tx`select pg_advisory_xact_lock(hashtextextended(${args.barberId}, 0))`;
      const [b] = await tx<{ user_id: string | null; photo_url: string | null }[]>`
        select user_id, photo_url from public.barbers where id = ${args.barberId} and shop_id = ${args.shopId} for update
      `;
      if (!b) throw notFound("Barber");
      if (b.user_id === args.userId) throw ownBarber();
      const [{ n }] = await tx<{ n: number }[]>`
        select count(*)::int n from public.bookings
        where barber_id = ${args.barberId} and status in ('confirmed', 'pending_payment') and starts_at >= ${args.now}
      `;
      if (n > 0) throw barberHasBookings(n);
      const gallery = await tx<{ url: string }[]>`
        select url from public.barber_gallery where barber_id = ${args.barberId} order by position
      `;
      await tx`delete from public.barbers where id = ${args.barberId} and shop_id = ${args.shopId}`;
      // An Owner keeps owning the Shop; a plain Barber login loses access.
      if (b.user_id) {
        await tx`delete from public.shop_members where shop_id = ${args.shopId} and user_id = ${b.user_id} and role = 'barber'`;
      }
      const photoUrls = [...(b.photo_url ? [b.photo_url] : []), ...gallery.map((g) => g.url)];
      return { photoUrls: [...new Set(photoUrls)], loginUserId: b.user_id };
    });
  }

  /** A Barber's upcoming Bookings, soonest first: what blocks deleting them (Q8). Owner only. */
  async function upcomingForBarber(args: ShopActor & { barberId: string; now: Date }): Promise<
    {
      bookingId: string;
      startsAt: string;
      kind: "booking" | "walk_in";
      status: "confirmed" | "pending_payment";
      clientName: string | null;
      serviceNameEn: string;
      serviceNameEs: string;
    }[]
  > {
    await requireOwner(sql, args.userId, args.shopId);
    const rows = await sql<
      {
        id: string;
        starts_at: Date;
        kind: "booking" | "walk_in";
        status: "confirmed" | "pending_payment";
        client_name: string | null;
        name_en: string;
        name_es: string;
      }[]
    >`
      select bk.id, bk.starts_at, bk.kind, bk.status, c.name client_name, s.name_en, s.name_es
      from public.bookings bk
      join public.services s on s.id = bk.service_id
      left join public.clients c on c.id = bk.client_id
      where bk.shop_id = ${args.shopId} and bk.barber_id = ${args.barberId}
        and bk.status in ('confirmed', 'pending_payment') and bk.starts_at >= ${args.now}
      order by bk.starts_at, bk.id
    `;
    return rows.map((r) => ({
      bookingId: r.id,
      startsAt: r.starts_at.toISOString(),
      kind: r.kind,
      status: r.status,
      clientName: r.client_name,
      serviceNameEn: r.name_en,
      serviceNameEs: r.name_es,
    }));
  }

  /** Create a Service, or edit one when serviceId is given. Durations sit on the 15-minute grid. */
  async function saveService(
    args: ShopActor & { serviceId?: string; nameEn: string; nameEs: string; durationMin: number; bufferMin: number },
  ): Promise<{ serviceId: string }> {
    await requireOwner(sql, args.userId, args.shopId);
    const nameEn = args.nameEn.trim();
    const nameEs = args.nameEs.trim() || nameEn;
    if (!nameEn || nameEn.length > 80 || nameEs.length > 80) throw invalid("Service name is required (max 80 characters).");
    if (!onGrid(args.durationMin)) throw invalid("Duration must be a multiple of 15 minutes.");
    if (!Number.isInteger(args.bufferMin) || args.bufferMin < 0 || args.bufferMin > 120) {
      throw invalid("Cleaning buffer must be between 0 and 120 minutes.");
    }
    if (args.serviceId) {
      const [row] = await sql<{ id: string }[]>`
        update public.services
        set name_en = ${nameEn}, name_es = ${nameEs}, duration_min = ${args.durationMin}, buffer_min = ${args.bufferMin}
        where id = ${args.serviceId} and shop_id = ${args.shopId}
        returning id
      `;
      if (!row) throw notFound("Service");
      return { serviceId: row.id };
    }
    const [row] = await sql<{ id: string }[]>`
      insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min, sort_order)
      values (
        ${args.shopId}, ${nameEn}, ${nameEs}, ${args.durationMin}, ${args.bufferMin},
        (select coalesce(max(sort_order) + 1, 0) from public.services where shop_id = ${args.shopId})
      )
      returning id
    `;
    return { serviceId: row.id };
  }

  /** Hide a Service from the booking page. Existing Bookings keep it. */
  async function archiveService(args: ShopActor & { serviceId: string }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    const rows = await sql`update public.services set active = false where id = ${args.serviceId} and shop_id = ${args.shopId}`;
    if (rows.count === 0) throw notFound("Service");
  }

  /**
   * Put the Shop's active Services in a new order (the order Clients see). The list must be
   * exactly the Shop's active Services, each once; anything else is refused and nothing changes.
   */
  async function reorderServices(args: ShopActor & { serviceIds: string[] }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    const ids = args.serviceIds;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string" && uuid.test(id)) || new Set(ids).size !== ids.length) {
      throw invalid("Send each of the Shop's Services once.");
    }
    await sql.begin(async (tx) => {
      const active = await tx<{ id: string }[]>`
        select id from public.services where shop_id = ${args.shopId} and active for update
      `;
      const want = new Set(active.map((r) => r.id));
      if (ids.length !== want.size || !ids.every((id) => want.has(id.toLowerCase()))) {
        throw invalid("Send each of the Shop's Services once.");
      }
      await tx`
        update public.services s set sort_order = o.pos - 1
        from unnest(${ids}::uuid[]) with ordinality as o(id, pos)
        where s.id = o.id and s.shop_id = ${args.shopId}
      `;
    });
  }

  /**
   * The Services tab's one save (PRD simplified flow, R20): a haircut's details, whether Clients
   * can book it, its one Shop price and which Barbers do it, all in one transaction. Prices live
   * per Barber in barber_services, so `priceCents` sets every Barber's row for this Service;
   * null keeps each Barber's own price (a per-Barber change stays on that Barber's page).
   * Barbers switched on get `priceCents`, or the lowest price already set for this Service.
   * Only active Barbers are switched on or off here; rows of inactive Barbers stay as they are.
   */
  async function saveHaircut(
    args: ShopActor & {
      serviceId?: string;
      nameEn: string;
      nameEs: string;
      durationMin: number;
      bufferMin: number;
      descriptionEn: string;
      descriptionEs: string;
      photoUrl: string | null;
      active: boolean;
      priceCents: number | null;
      barberIds: string[];
    },
  ): Promise<{ serviceId: string }> {
    await requireOwner(sql, args.userId, args.shopId);
    const nameEn = args.nameEn.trim();
    const nameEs = args.nameEs.trim() || nameEn;
    if (!nameEn || nameEn.length > 80 || nameEs.length > 80) throw invalid("Service name is required (max 80 characters).");
    if (!onGrid(args.durationMin) || args.durationMin > 240) throw invalid("Duration must be a multiple of 15 minutes.");
    if (!Number.isInteger(args.bufferMin) || args.bufferMin < 0 || args.bufferMin > 120) {
      throw invalid("Cleaning buffer must be between 0 and 120 minutes.");
    }
    const descriptionEn = args.descriptionEn.trim();
    const descriptionEs = args.descriptionEs.trim();
    if (descriptionEn.length > 300 || descriptionEs.length > 300) throw invalid("Descriptions are up to 300 characters.");
    if (args.photoUrl !== null && !httpsUrl(args.photoUrl)) throw invalid("Photo must be an https link.");
    if (args.priceCents !== null && !isCents(args.priceCents)) throw invalid("Price must be a whole number of cents.");
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const barberIds = args.barberIds.map((id) => id.toLowerCase());
    if (!barberIds.every((id) => uuid.test(id)) || new Set(barberIds).size !== barberIds.length) {
      throw invalid("Send each Barber once.");
    }
    if (args.serviceId !== undefined && !uuid.test(args.serviceId)) throw notFound("Service");

    return sql.begin(async (tx) => {
      const active = await tx<{ id: string }[]>`
        select id from public.barbers where shop_id = ${args.shopId} and active for update
      `;
      const activeIds = new Set(active.map((b) => b.id));
      if (!barberIds.every((id) => activeIds.has(id))) throw notFound("Barber");

      let serviceId: string;
      if (args.serviceId) {
        const [was] = await tx<{ active: boolean }[]>`
          select active from public.services where id = ${args.serviceId} and shop_id = ${args.shopId} for update
        `;
        if (!was) throw notFound("Service");
        // Shown again after being hidden: it goes to the end of the list Clients see.
        const backAtEnd = args.active && !was.active;
        await tx`
          update public.services
          set name_en = ${nameEn}, name_es = ${nameEs}, duration_min = ${args.durationMin}, buffer_min = ${args.bufferMin},
              description_en = ${descriptionEn}, description_es = ${descriptionEs}, photo_url = ${args.photoUrl},
              active = ${args.active}
              ${backAtEnd ? tx`, sort_order = (select coalesce(max(sort_order) + 1, 0) from public.services where shop_id = ${args.shopId} and active)` : tx``}
          where id = ${args.serviceId} and shop_id = ${args.shopId}
        `;
        serviceId = args.serviceId;
      } else {
        const [row] = await tx<{ id: string }[]>`
          insert into public.services
            (shop_id, name_en, name_es, duration_min, buffer_min, description_en, description_es, photo_url, active, sort_order)
          values (
            ${args.shopId}, ${nameEn}, ${nameEs}, ${args.durationMin}, ${args.bufferMin},
            ${descriptionEn}, ${descriptionEs}, ${args.photoUrl}, ${args.active},
            (select coalesce(max(sort_order) + 1, 0) from public.services where shop_id = ${args.shopId})
          )
          returning id
        `;
        serviceId = row.id;
      }

      const offered = await tx<{ barber_id: string; price_cents: number }[]>`
        select barber_id, price_cents from public.barber_services
        where shop_id = ${args.shopId} and service_id = ${serviceId}
      `;
      if (args.priceCents !== null) {
        await tx`
          update public.barber_services set price_cents = ${args.priceCents}
          where shop_id = ${args.shopId} and service_id = ${serviceId}
        `;
      }
      const has = new Set(offered.map((o) => o.barber_id));
      const adding = barberIds.filter((id) => !has.has(id));
      if (adding.length) {
        const price = args.priceCents ?? (offered.length ? Math.min(...offered.map((o) => o.price_cents)) : null);
        if (price === null) throw invalid("A price is needed before a Barber can offer this Service.");
        await tx`
          insert into public.barber_services (shop_id, barber_id, service_id, price_cents)
          select ${args.shopId}, b, ${serviceId}, ${price} from unnest(${adding}::uuid[]) as b
        `;
      }
      const dropping = [...activeIds].filter((id) => has.has(id) && !barberIds.includes(id));
      if (dropping.length) {
        await tx`
          delete from public.barber_services
          where shop_id = ${args.shopId} and service_id = ${serviceId} and barber_id = any(${dropping}::uuid[])
        `;
      }
      return { serviceId };
    });
  }

  /** What one Barber charges for a Service (and optionally how long it takes them). Owner only. */
  async function setBarberPrice(
    args: ShopActor & { barberId: string; serviceId: string; priceCents: number; durationOverrideMin?: number | null },
  ): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    if (!isCents(args.priceCents)) throw invalid("Price must be a whole number of cents.");
    const override = args.durationOverrideMin ?? null;
    if (override !== null && !onGrid(override)) throw invalid("Duration must be a multiple of 15 minutes.");
    // Both must be this Shop's: the upsert below would otherwise overwrite another Shop's row.
    await requireBarberInShop(sql, args.shopId, args.barberId);
    await requireServiceInShop(sql, args.shopId, args.serviceId);
    try {
      await sql`
        insert into public.barber_services (shop_id, barber_id, service_id, price_cents, duration_override_min)
        values (${args.shopId}, ${args.barberId}, ${args.serviceId}, ${args.priceCents}, ${override})
        on conflict (barber_id, service_id) do update
          set price_cents = excluded.price_cents, duration_override_min = excluded.duration_override_min
          where barber_services.shop_id = excluded.shop_id
      `;
    } catch (e) {
      if (pgCode(e) === PG_FOREIGN_KEY_VIOLATION) throw notFound("Barber or Service"); // not in this Shop
      throw e;
    }
  }

  /** The Barber stops offering a Service. */
  async function removeBarberPrice(args: ShopActor & { barberId: string; serviceId: string }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    await requireBarberInShop(sql, args.shopId, args.barberId);
    await requireServiceInShop(sql, args.shopId, args.serviceId);
    await sql`
      delete from public.barber_services
      where shop_id = ${args.shopId} and barber_id = ${args.barberId} and service_id = ${args.serviceId}
    `;
  }

  /**
   * A promotion: a special price with an end date, for every Barber who offers the
   * Service (or one Barber). No caps, no approvals. Pass null to end it now.
   */
  async function setSpecialPrice(
    args: ShopActor & { serviceId: string; barberId?: string; specialPriceCents: number | null; endsAt: Date | null },
  ): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    await requireServiceInShop(sql, args.shopId, args.serviceId);
    if (args.barberId) await requireBarberInShop(sql, args.shopId, args.barberId);
    const clear = args.specialPriceCents === null || args.endsAt === null;
    if (!clear && !isCents(args.specialPriceCents!)) throw invalid("Price must be a whole number of cents.");
    const rows = await sql`
      update public.barber_services
      set special_price_cents = ${clear ? null : args.specialPriceCents},
          special_ends_at = ${clear ? null : args.endsAt}
      where shop_id = ${args.shopId} and service_id = ${args.serviceId}
        ${args.barberId ? sql`and barber_id = ${args.barberId}` : sql``}
    `;
    if (rows.count === 0) throw notFound("Service price");
  }

  /**
   * An Offer: one special price on one haircut, through the end of the Owner's picked day
   * (Shop time zone), for every Barber who does it. The price must be lower than every
   * Barber's regular price, otherwise nothing is saved (OFFER_NOT_LOWER in details.reason).
   * The end day runs from today to 365 days ahead. Owner only; `now` is for tests.
   */
  async function setOffer(
    args: ShopActor & { serviceId: string; priceCents: number; endsOn: string; now?: Date },
  ): Promise<{ barbers: number }> {
    await requireOwner(sql, args.userId, args.shopId);
    await requireServiceInShop(sql, args.shopId, args.serviceId);
    if (!isCents(args.priceCents)) throw invalid("Price must be a whole number of cents.");
    const endsOn = dateOrThrow(args.endsOn);
    const [shop] = await sql<{ timezone: string }[]>`select timezone from public.shops where id = ${args.shopId}`;
    if (!shop) throw notFound("Shop");
    const today = toLocal(args.now ?? new Date(), shop.timezone).date;
    if (endsOn < today || endsOn > addDays(today, 365)) {
      throw new BookingError("INVALID_INPUT", "The Offer must end between today and 365 days from now.", { reason: "OFFER_DATE" });
    }
    const endsAt = localDayRange(endsOn, shop.timezone).end;
    return sql.begin(async (tx) => {
      const rows = await tx<{ barber_id: string; price_cents: number }[]>`
        select barber_id, price_cents from public.barber_services
        where shop_id = ${args.shopId} and service_id = ${args.serviceId}
        for update
      `;
      if (rows.length === 0) throw notFound("Service price");
      if (rows.some((r) => args.priceCents >= r.price_cents)) {
        throw new BookingError("INVALID_INPUT", "The Offer price must be lower than every Barber's regular price.", {
          reason: "OFFER_NOT_LOWER",
          lowestRegularCents: Math.min(...rows.map((r) => r.price_cents)),
        });
      }
      await tx`
        update public.barber_services
        set special_price_cents = ${args.priceCents}, special_ends_at = ${endsAt}
        where shop_id = ${args.shopId} and service_id = ${args.serviceId}
      `;
      return { barbers: rows.length };
    });
  }

  /** End an Offer now: clears the special price on every Barber's row of this haircut. Owner only. */
  async function endOffer(args: ShopActor & { serviceId: string }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    await requireServiceInShop(sql, args.shopId, args.serviceId);
    await sql`
      update public.barber_services
      set special_price_cents = null, special_ends_at = null
      where shop_id = ${args.shopId} and service_id = ${args.serviceId}
    `;
  }

  /**
   * Replace a Barber's whole week. Weekdays left out are days off. A Barber sets
   * their own; the Owner can fix anyone's. Existing Bookings are not moved.
   */
  async function setWeeklyHours(args: ShopActor & { barberId: string; days: DayHours[] }): Promise<void> {
    await authorizeForBarber(sql, args.userId, args.shopId, args.barberId);
    checkWeek(args.days);
    await sql.begin(async (tx) => {
      await tx`delete from public.weekly_hours where shop_id = ${args.shopId} and barber_id = ${args.barberId}`;
      for (const d of args.days) {
        await tx`
          insert into public.weekly_hours (shop_id, barber_id, weekday, start_time, end_time, break_start, break_end)
          values (${args.shopId}, ${args.barberId}, ${d.weekday}, ${d.start}, ${d.end}, ${d.breakStart || null}, ${d.breakEnd || null})
        `;
      }
    });
  }

  async function removeBarberDayOff(args: ShopActor & { barberId: string; date: string }): Promise<void> {
    await authorizeForBarber(sql, args.userId, args.shopId, args.barberId);
    await sql`delete from public.barber_time_off where shop_id = ${args.shopId} and barber_id = ${args.barberId} and day = ${dateOrThrow(args.date)}::date`;
  }

  async function removeShopClosedDay(args: ShopActor & { date: string }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    await sql`delete from public.shop_closed_days where shop_id = ${args.shopId} and day = ${dateOrThrow(args.date)}::date`;
  }

  /**
   * How long before a Booking the Client can still cancel or change online.
   * Over 2 hours, the reminder text arrives after the cutoff, so the Owner gets a warning.
   */
  async function setCancelCutoff(
    args: ShopActor & { minutes: number },
  ): Promise<{ warning: "REMINDER_AFTER_CUTOFF" | null }> {
    await requireOwner(sql, args.userId, args.shopId);
    if (!Number.isInteger(args.minutes) || args.minutes < 0 || args.minutes > 7 * 24 * 60) {
      throw invalid("Cutoff must be between 0 minutes and 7 days.");
    }
    await sql`update public.shops set cancel_cutoff_minutes = ${args.minutes} where id = ${args.shopId}`;
    return { warning: args.minutes > RULES.reminderLeadMin ? "REMINDER_AFTER_CUTOFF" : null };
  }

  /** Stop a phone number from booking in this Shop (the engine refuses it). */
  async function blockPhone(args: ShopActor & { phone: string }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    const phone = phoneOrThrow(args.phone);
    await sql`
      insert into public.clients (shop_id, name, phone_e164, blocked)
      values (${args.shopId}, 'Blocked number', ${phone}, true)
      on conflict (shop_id, phone_e164) do update set blocked = true
    `;
  }

  async function unblockPhone(args: ShopActor & { phone: string }): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    const phone = phoneOrThrow(args.phone);
    await sql`update public.clients set blocked = false where shop_id = ${args.shopId} and phone_e164 = ${phone}`;
  }

  async function listBlocked(args: ShopActor): Promise<{ phone: string; name: string }[]> {
    await requireOwner(sql, args.userId, args.shopId);
    const rows = await sql<{ phone_e164: string; name: string }[]>`
      select phone_e164, name from public.clients where shop_id = ${args.shopId} and blocked order by name
    `;
    return rows.map((r) => ({ phone: r.phone_e164, name: r.name }));
  }

  /** What Clients see about a Barber. The Barber edits their own; the Owner can edit anyone's. */
  async function updateBarberProfile(
    args: ShopActor & {
      barberId: string;
      displayName: string;
      /** The English bio. */
      bio: string;
      /** The Spanish bio (Q35). Left out: unchanged. */
      bioEs?: string;
      specialties: string[];
      photoUrl: string | null;
      /** Owner-only contact (Q27). Left out: unchanged; null or blank: cleared. */
      phone?: string | null;
      /** Instagram handle, with or without "@". Left out: unchanged; null or blank: cleared. */
      instagram?: string | null;
      /** Owner-only email for booking alerts. Left out: unchanged; null or blank: cleared. */
      email?: string | null;
    },
  ): Promise<void> {
    const role = await authorizeForBarber(sql, args.userId, args.shopId, args.barberId);
    // Owner-only fields (Q27): a Barber editing their own profile may not send them.
    if ((args.email !== undefined || args.phone !== undefined) && !role.owner) throw forbidden();
    const email = args.email === undefined ? undefined : normalizeEmail(args.email);
    if (email === "invalid") throw new BookingError("INVALID_EMAIL", "That email doesn't look right.");
    const displayName = args.displayName.trim();
    const specialties = args.specialties.map((x) => x.trim()).filter(Boolean);
    if (!displayName || displayName.length > 60) throw invalid("Name is required (max 60 characters).");
    if (args.bio.length > 500 || (args.bioEs?.length ?? 0) > 500) throw invalid("Bio is too long (max 500 characters).");
    if (specialties.length > 8 || specialties.some((x) => x.length > 40)) throw invalid("Up to 8 short specialties.");
    if (args.photoUrl !== null && !httpsUrl(args.photoUrl)) throw invalid("Photo must be an https link.");
    const phone = args.phone === undefined ? undefined : optionalPhone(args.phone);
    const instagram = args.instagram === undefined ? undefined : normalizeInstagram(args.instagram);
    if (instagram === "invalid") throw invalid("Instagram must be a handle like @name (letters, numbers, . and _, max 30).");
    await sql`
      update public.barbers
      set display_name = ${displayName}, bio = ${args.bio.trim()}, specialties = ${specialties}, photo_url = ${args.photoUrl}
        ${args.bioEs === undefined ? sql`` : sql`, bio_es = ${args.bioEs.trim()}`}
        ${phone === undefined ? sql`` : sql`, phone_e164 = ${phone}`}
        ${instagram === undefined ? sql`` : sql`, instagram = ${instagram}`}
        ${email === undefined ? sql`` : sql`, email = ${email}`}
      where id = ${args.barberId} and shop_id = ${args.shopId}
    `;
  }

  /**
   * How a Barber gets Booking alerts (simplified flow R32): `email` or `sms`. Owner only,
   * since Barbers don't sign in. `locale` (the Owner's app language) becomes the alerts'
   * language. Text needs the Barber's phone (INVALID_INPUT without one); whether the Shop
   * can text is checked when each alert goes out, and it goes by email when it can't.
   */
  async function setBarberAlertChannel(
    args: ShopActor & { barberId: string; channel: "email" | "sms"; locale: "en" | "es" },
  ): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    await requireBarberInShop(sql, args.shopId, args.barberId);
    if (args.channel !== "email" && args.channel !== "sms") throw invalid("Alerts go by email or text.");
    if (args.locale !== "en" && args.locale !== "es") throw invalid("Alerts are in English or Spanish.");
    const rows = await sql`
      update public.barbers set alert_channel = ${args.channel}, alert_locale = ${args.locale}
      where id = ${args.barberId} and shop_id = ${args.shopId}
        and (${args.channel} = 'email' or phone_e164 is not null)
    `;
    if (rows.count === 0) throw invalid("Add the Barber's phone number to send alerts by text.");
  }

  /** Replace a Barber's gallery, in display order (up to 6 photos). */
  async function setGallery(args: ShopActor & { barberId: string; urls: string[] }): Promise<void> {
    await authorizeForBarber(sql, args.userId, args.shopId, args.barberId);
    if (args.urls.length > MAX_GALLERY) throw invalid(`A gallery holds at most ${MAX_GALLERY} photos.`);
    if (!args.urls.every(httpsUrl)) throw invalid("Photos must be https links.");
    await sql.begin(async (tx) => {
      await tx`delete from public.barber_gallery where shop_id = ${args.shopId} and barber_id = ${args.barberId}`;
      for (const [position, url] of args.urls.entries()) {
        await tx`
          insert into public.barber_gallery (shop_id, barber_id, url, position)
          values (${args.shopId}, ${args.barberId}, ${url}, ${position})
        `;
      }
    });
  }

  /** What the Owner edits on Settings -> Shop profile. The booking link (slug) is not here: only we change it (Q21). */
  async function getShopProfile(args: ShopActor): Promise<ShopProfile> {
    await requireOwner(sql, args.userId, args.shopId);
    const [s] = await sql<
      {
        slug: string;
        name: string;
        phone: string | null;
        address: string | null;
        about_en: string;
        about_es: string;
        logo_url: string | null;
        cover_url: string | null;
      }[]
    >`
      select slug, name, phone, address, about_en, about_es, logo_url, cover_url from public.shops where id = ${args.shopId}
    `;
    if (!s) throw notFound("Shop");
    return {
      slug: s.slug,
      name: s.name,
      phone: s.phone,
      address: s.address,
      aboutEn: s.about_en,
      aboutEs: s.about_es,
      logoUrl: s.logo_url,
      coverUrl: s.cover_url,
    };
  }

  /**
   * How the Shop looks to Clients at the top of /b (M5). Owner only. Phone is stored in
   * E.164 like everywhere else (blank clears it); about follows Q35 (either language may be
   * blank, Clients fall back to the other). There is no slug parameter on purpose (Q21).
   */
  async function updateShopProfile(
    args: ShopActor & {
      name: string;
      phone: string | null;
      address: string | null;
      aboutEn: string;
      aboutEs: string;
      logoUrl: string | null;
      coverUrl: string | null;
    },
  ): Promise<void> {
    await requireOwner(sql, args.userId, args.shopId);
    const name = args.name.trim();
    if (!name || name.length > 80) throw invalid("Shop name is required (max 80 characters).");
    const phone = optionalPhone(args.phone);
    const address = args.address?.trim() || null;
    if (address && address.length > 200) throw invalid("Address is too long (max 200 characters).");
    const aboutEn = args.aboutEn.trim();
    const aboutEs = args.aboutEs.trim();
    if (aboutEn.length > 600 || aboutEs.length > 600) throw invalid("About is too long (max 600 characters).");
    const logoUrl = args.logoUrl || null;
    const coverUrl = args.coverUrl || null;
    if ((logoUrl !== null && !httpsUrl(logoUrl)) || (coverUrl !== null && !httpsUrl(coverUrl))) {
      throw invalid("Photos must be https links.");
    }
    const rows = await sql`
      update public.shops
      set name = ${name}, phone = ${phone}, address = ${address}, about_en = ${aboutEn}, about_es = ${aboutEs},
          logo_url = ${logoUrl}, cover_url = ${coverUrl}
      where id = ${args.shopId}
    `;
    if (rows.count === 0) throw notFound("Shop");
  }

  return {
    getShopProfile,
    updateShopProfile,
    blockPhone,
    unblockPhone,
    listBlocked,
    updateBarberProfile,
    setBarberAlertChannel,
    setGallery,
    addBarber,
    deleteBarber,
    upcomingForBarber,
    saveService,
    archiveService,
    reorderServices,
    saveHaircut,
    setBarberPrice,
    removeBarberPrice,
    setSpecialPrice,
    setOffer,
    endOffer,
    setWeeklyHours,
    removeBarberDayOff,
    removeShopClosedDay,
    setCancelCutoff,
  };
}

export type ShopAdmin = ReturnType<typeof createShopAdmin>;
