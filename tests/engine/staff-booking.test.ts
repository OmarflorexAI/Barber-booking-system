import { afterAll, afterEach, describe, expect, it } from "vitest";
import { at, book, dropShop, engine, makeShop, makeUser, NOW, outboxTypes, sql, TOMORROW, uniquePhone, type TestShop } from "./fixtures";

/**
 * Simplified flow step 4 (Bookings → New booking): the Shop books for a Client who called,
 * and logs a Walk-in that can carry the Client's name and phone.
 */

const shops: TestShop[] = [];
async function newShop(opts: Parameters<typeof makeShop>[0] = {}) {
  const s = await makeShop(opts);
  shops.push(s);
  return s;
}
afterEach(async () => {
  for (const s of shops.splice(0)) await dropShop(s);
});
afterAll(async () => {
  await sql.end();
});

const staffBook = (shop: TestShop, userId: string, over: Partial<Parameters<typeof engine.createBooking>[0]> = {}) =>
  engine.createBooking({
    shopId: shop.shopId,
    serviceId: shop.cut,
    barberId: shop.alex,
    startsAt: at(TOMORROW, 10),
    client: { name: "Phone Client", phone: uniquePhone() },
    paymentMethod: "in_person",
    bookedBy: userId,
    now: NOW,
    ...over,
  });

describe("staff booking for a Client who called", () => {
  it("confirms the Booking and writes the outbox rows like any Booking", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await staffBook(shop, owner, { note: "Low fade" });
    expect(booking.status).toBe("confirmed");
    expect(await outboxTypes(booking.id)).toContain("barber_alert");
  });

  it("lets the Shop book a Client the Client-only gates would stop", async () => {
    const shop = await newShop({ onlinePayments: true });
    const owner = await makeUser(shop.shopId, "owner");
    const phone = uniquePhone();
    await book(shop, { client: { name: "C", phone }, startsAt: at(TOMORROW, 9) });
    await book(shop, { client: { name: "C", phone }, startsAt: at(TOMORROW, 9, 30) });
    await sql`update public.clients set blocked = true where shop_id = ${shop.shopId} and phone_e164 = ${phone}`;
    await expect(book(shop, { client: { name: "C", phone }, startsAt: at(TOMORROW, 11) })).rejects.toMatchObject({ code: "PHONE_BLOCKED" });
    const { booking } = await staffBook(shop, owner, { client: { name: "C", phone }, startsAt: at(TOMORROW, 11) });
    expect(booking.status).toBe("confirmed");
  });

  it("refuses someone who is not staff of that Barber, and online payment", async () => {
    const shop = await newShop();
    const barberUser = await makeUser(shop.shopId, "barber", shop.alex);
    await expect(staffBook(shop, barberUser, { barberId: shop.blake })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(staffBook(shop, barberUser, { paymentMethod: "online" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("still refuses a taken time", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    await book(shop);
    await expect(staffBook(shop, owner)).rejects.toMatchObject({ code: "SLOT_TAKEN" });
  });
});

describe("Walk-in with a Client", () => {
  it("links the Walk-in to the Client when a name and phone are given", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const phone = uniquePhone();
    const walkIn = await engine.logWalkIn({
      userId: owner,
      shopId: shop.shopId,
      barberId: shop.alex,
      serviceId: shop.cut,
      client: { name: "  Walk  In ", phone },
      now: NOW,
    });
    const [row] = await sql<{ name: string; kind: string }[]>`
      select c.name, b.kind from public.bookings b join public.clients c on c.id = b.client_id where b.id = ${walkIn.id}
    `;
    expect(row).toEqual({ name: "Walk In", kind: "walk_in" });
  });

  it("rejects a bad phone and keeps working without a Client", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const base = { userId: owner, shopId: shop.shopId, barberId: shop.alex, serviceId: shop.cut, now: NOW };
    await expect(engine.logWalkIn({ ...base, client: { name: "A", phone: "12" } })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const walkIn = await engine.logWalkIn(base);
    const [row] = await sql<{ client_id: string | null }[]>`select client_id from public.bookings where id = ${walkIn.id}`;
    expect(row.client_id).toBeNull();
  });
});
