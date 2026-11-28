import type { Sql } from "postgres";
import { requireOwner } from "@/server/booking-engine/access";
import { invalid, notFound } from "@/server/booking-engine/errors";

/**
 * The Owner's Clients tab: the Shop's Clients (from their Bookings), a search and one Client's
 * history. Owner only. A "visit" is an arrived Booking; "spent" is the price of those.
 * Blocking itself lives in shop-admin (blockPhone / unblockPhone).
 */

type ShopActor = { userId: string; shopId: string };

/** The name the engine gives a number blocked before it ever booked; not worth showing. */
export const PLACEHOLDER_NAME = "Blocked number";

export type ClientRow = {
  id: string;
  /** Null for a number that was blocked before it ever booked. */
  name: string | null;
  phone: string;
  blocked: boolean;
  visits: number;
  /** The start of the latest arrived Booking, or null. */
  lastVisit: Date | null;
};

export type ClientVisit = {
  id: string;
  startsAt: Date;
  status: string;
  serviceEn: string;
  serviceEs: string;
  barberName: string;
  priceCents: number;
};

export type ClientDetail = {
  id: string;
  name: string | null;
  phone: string;
  blocked: boolean;
  visits: number;
  spentCents: number;
  lastVisit: Date | null;
  lastService: { en: string; es: string; barberName: string } | null;
  history: ClientVisit[];
};

export type Clients = ReturnType<typeof createClients>;

const MAX_LIST = 200;

export function createClients(sql: Sql) {
  /** Clients, newest visit first (a number blocked then unblocked that never booked drops off); `query` matches a name or digits of the phone. */
  async function listClients(args: ShopActor & { query?: string; blockedOnly?: boolean }): Promise<ClientRow[]> {
    await requireOwner(sql, args.userId, args.shopId);
    const q = (args.query ?? "").trim().slice(0, 60);
    const digits = q.replace(/\D/g, "");
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const phoneLike = digits.length >= 3 ? `%${digits}%` : null;
    const rows = await sql<{ id: string; name: string; phone_e164: string; blocked: boolean; visits: number; last_visit: Date | null; last_booked: Date | null }[]>`
      select c.id, c.name, c.phone_e164, c.blocked,
             count(b.id) filter (where b.status = 'arrived')::int as visits,
             max(b.starts_at) filter (where b.status = 'arrived') as last_visit,
             max(b.starts_at) filter (where b.status <> 'cancelled') as last_booked
      from public.clients c
      left join public.bookings b on b.shop_id = c.shop_id and b.client_id = c.id
      where c.shop_id = ${args.shopId}
        and (${args.blockedOnly ?? false} = false or c.blocked)
        and (${q === ""} or c.name ilike ${like} or (${phoneLike}::text is not null and c.phone_e164 like ${phoneLike ?? ""}))
      group by c.id
      having c.blocked or count(b.id) > 0
      order by max(b.starts_at) filter (where b.status = 'arrived') desc nulls last,
               max(b.starts_at) filter (where b.status <> 'cancelled') desc nulls last,
               c.name, c.id
      limit ${MAX_LIST}
    `;
    return rows.map((r) => ({
      id: r.id,
      name: r.name === PLACEHOLDER_NAME ? null : r.name,
      phone: r.phone_e164,
      blocked: r.blocked,
      visits: r.visits,
      lastVisit: r.last_visit,
    }));
  }

  /** One Client with their numbers and full Booking history (newest first). */
  async function getClient(args: ShopActor & { clientId: string }): Promise<ClientDetail> {
    await requireOwner(sql, args.userId, args.shopId);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.clientId)) throw invalid("Bad Client id.");
    const [c] = await sql<{ id: string; name: string; phone_e164: string; blocked: boolean }[]>`
      select id, name, phone_e164, blocked from public.clients where shop_id = ${args.shopId} and id = ${args.clientId}
    `;
    if (!c) throw notFound("Client");
    const hist = await sql<
      { id: string; starts_at: Date; status: string; name_en: string; name_es: string; barber: string; price_cents: number }[]
    >`
      select b.id, b.starts_at, b.status, s.name_en, s.name_es, br.display_name as barber, b.price_cents
      from public.bookings b
      join public.services s on s.shop_id = b.shop_id and s.id = b.service_id
      join public.barbers br on br.shop_id = b.shop_id and br.id = b.barber_id
      where b.shop_id = ${args.shopId} and b.client_id = ${args.clientId}
      order by b.starts_at desc
      limit 200
    `;
    const history: ClientVisit[] = hist.map((h) => ({
      id: h.id,
      startsAt: h.starts_at,
      status: h.status,
      serviceEn: h.name_en,
      serviceEs: h.name_es,
      barberName: h.barber,
      priceCents: h.price_cents,
    }));
    const arrived = history.filter((h) => h.status === "arrived");
    const last = arrived[0] ?? null;
    return {
      id: c.id,
      name: c.name === PLACEHOLDER_NAME ? null : c.name,
      phone: c.phone_e164,
      blocked: c.blocked,
      visits: arrived.length,
      spentCents: arrived.reduce((sum, h) => sum + h.priceCents, 0),
      lastVisit: last?.startsAt ?? null,
      lastService: last ? { en: last.serviceEn, es: last.serviceEs, barberName: last.barberName } : null,
      history,
    };
  }

  return { listClients, getClient };
}
