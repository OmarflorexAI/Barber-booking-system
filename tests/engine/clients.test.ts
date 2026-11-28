import { afterEach, afterAll, beforeEach, describe, expect, it } from "vitest";
import { isBookingError } from "@/server/booking-engine";
import { createClients } from "@/server/clients";
import { createShopAdmin } from "@/server/shop-admin";
import { at, book, dropShop, makeLoneUser, makeShop, makeUser, dropUser, sql, TOMORROW, uniquePhone, type TestShop } from "./fixtures";

/**
 * The Clients tab: list, search, newest visit first, visits and total spent (arrived only),
 * last haircut, history, Owner only. Real Postgres with throwaway Shops and an injected clock.
 */
const clients = createClients(sql);
const admin = createShopAdmin(sql);

let shop: TestShop;
let owner: string;
let barberUser: string;
let stranger: string;

beforeEach(async () => {
  shop = await makeShop();
  owner = await makeUser(shop.shopId, "owner");
  barberUser = await makeUser(shop.shopId, "barber", shop.blake);
  stranger = await makeLoneUser();
});
afterEach(async () => {
  await dropShop(shop);
});
afterAll(async () => {
  await dropUser(stranger);
  await sql.end();
});

const as = (userId: string) => ({ userId, shopId: shop.shopId });
const setStatus = (id: string, status: "arrived" | "no_show") => sql`update public.bookings set status = ${status} where id = ${id}`;

async function twoClients() {
  const luisPhone = uniquePhone();
  const anaPhone = uniquePhone();
  const l1 = await book(shop, { client: { name: "Luis Peña", phone: luisPhone }, startsAt: at(TOMORROW, 10) });
  const l2 = await book(shop, { client: { name: "Luis Peña", phone: luisPhone }, startsAt: at(TOMORROW, 11), serviceId: shop.fade });
  const a1 = await book(shop, { client: { name: "Ana Gómez", phone: anaPhone }, startsAt: at(TOMORROW, 12), barberId: shop.blake });
  await setStatus(l1.booking.id, "arrived");
  await setStatus(l2.booking.id, "arrived");
  await setStatus(a1.booking.id, "arrived");
  return { luisPhone, anaPhone, l1, l2, a1 };
}

describe("listClients", () => {
  it("lists Clients newest visit first with their visit counts", async () => {
    const { luisPhone, anaPhone } = await twoClients();
    const rows = await clients.listClients(as(owner));
    expect(rows.map((r) => r.phone)).toEqual([anaPhone, luisPhone]); // Ana's visit starts at 12:00, Luis's last at 11:00
    expect(rows.find((r) => r.phone === luisPhone)!.visits).toBe(2);
    expect(rows[0].lastVisit).toEqual(at(TOMORROW, 12));
    expect(rows[0].blocked).toBe(false);
  });

  it("searches by name, by part of a name and by phone digits", async () => {
    const { luisPhone, anaPhone } = await twoClients();
    expect((await clients.listClients({ ...as(owner), query: "luis" })).map((r) => r.phone)).toEqual([luisPhone]);
    expect((await clients.listClients({ ...as(owner), query: "gó" })).map((r) => r.phone)).toEqual([anaPhone]);
    const digits = anaPhone.slice(-7);
    expect((await clients.listClients({ ...as(owner), query: `${digits.slice(0, 3)}-${digits.slice(3)}` })).map((r) => r.phone)).toEqual([anaPhone]);
    expect(await clients.listClients({ ...as(owner), query: "zzz" })).toEqual([]);
    // % and _ are plain characters, not wildcards.
    expect(await clients.listClients({ ...as(owner), query: "%" })).toEqual([]);
  });

  it("shows blocked numbers under the Blocked filter, even one that never booked", async () => {
    const { luisPhone } = await twoClients();
    const ghost = uniquePhone();
    await admin.blockPhone({ ...as(owner), phone: ghost });
    await admin.blockPhone({ ...as(owner), phone: luisPhone });
    const blocked = await clients.listClients({ ...as(owner), blockedOnly: true });
    expect(blocked.map((r) => r.phone).sort()).toEqual([ghost, luisPhone].sort());
    expect(blocked.find((r) => r.phone === ghost)!.name).toBeNull();
    expect(blocked.every((r) => r.blocked)).toBe(true);
    await admin.unblockPhone({ ...as(owner), phone: luisPhone });
    expect((await clients.listClients({ ...as(owner), blockedOnly: true })).map((r) => r.phone)).toEqual([ghost]);
    // A number that never booked leaves the list for good once unblocked.
    await admin.unblockPhone({ ...as(owner), phone: ghost });
    expect((await clients.listClients(as(owner))).map((r) => r.phone)).not.toContain(ghost);
  });

  it("is Owner only and never crosses Shops", async () => {
    await twoClients();
    for (const userId of [barberUser, stranger]) {
      await expect(clients.listClients(as(userId))).rejects.toSatisfy((e) => isBookingError(e) && e.code === "FORBIDDEN");
    }
    const other = await makeShop();
    const otherOwner = await makeUser(other.shopId, "owner");
    try {
      expect(await clients.listClients({ userId: otherOwner, shopId: other.shopId })).toEqual([]);
    } finally {
      await dropShop(other);
    }
  });
});

describe("getClient", () => {
  it("counts only arrived Bookings and totals what they cost", async () => {
    const { luisPhone, l1, l2 } = await twoClients();
    const lone = await book(shop, { client: { name: "Luis Peña", phone: luisPhone }, startsAt: at(TOMORROW, 15) });
    await setStatus(lone.booking.id, "no_show");
    const [row] = await sql<{ id: string }[]>`select id from public.clients where shop_id = ${shop.shopId} and phone_e164 = ${luisPhone}`;
    const c = await clients.getClient({ ...as(owner), clientId: row.id });
    expect(c.name).toBe("Luis Peña");
    expect(c.visits).toBe(2);
    expect(c.spentCents).toBe(6000); // two arrived haircuts at $30; the no-show doesn't count
    expect(c.lastVisit).toEqual(at(TOMORROW, 11));
    expect(c.lastService).toMatchObject({ en: "Fade", barberName: "Alex" });
    expect(c.history.map((h) => h.id)).toEqual([lone.booking.id, l2.booking.id, l1.booking.id]); // newest first
    expect(c.history.map((h) => h.status)).toEqual(["no_show", "arrived", "arrived"]);
    expect(c.blocked).toBe(false);
  });

  it("answers for a Client with no visits yet and reflects Block", async () => {
    const phone = uniquePhone();
    await book(shop, { client: { name: "New Guy", phone } });
    const [row] = await sql<{ id: string }[]>`select id from public.clients where shop_id = ${shop.shopId} and phone_e164 = ${phone}`;
    await admin.blockPhone({ ...as(owner), phone });
    const c = await clients.getClient({ ...as(owner), clientId: row.id });
    expect(c).toMatchObject({ visits: 0, spentCents: 0, lastVisit: null, lastService: null, blocked: true });
    expect(c.history).toHaveLength(1);
  });

  it("is Owner only, and another Shop's Client is not found", async () => {
    const { luisPhone } = await twoClients();
    const [row] = await sql<{ id: string }[]>`select id from public.clients where shop_id = ${shop.shopId} and phone_e164 = ${luisPhone}`;
    await expect(clients.getClient({ ...as(barberUser), clientId: row.id })).rejects.toSatisfy((e) => isBookingError(e) && e.code === "FORBIDDEN");
    const other = await makeShop();
    const otherOwner = await makeUser(other.shopId, "owner");
    try {
      await expect(clients.getClient({ userId: otherOwner, shopId: other.shopId, clientId: row.id })).rejects.toSatisfy(
        (e) => isBookingError(e) && e.code === "NOT_FOUND",
      );
      await expect(clients.getClient({ ...as(owner), clientId: "nope" })).rejects.toSatisfy((e) => isBookingError(e) && e.code === "INVALID_INPUT");
    } finally {
      await dropShop(other);
    }
  });
});
