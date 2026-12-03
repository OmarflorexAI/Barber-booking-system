import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { isBookingError } from "@/server/booking-engine";
import { at, book, dropShop, engine, makeShop, NOW, sql, TOMORROW, uniquePhone, type TestShop } from "./fixtures";

/**
 * An online hold that ran out frees its time on its own: availability stops showing it
 * as busy and a new Booking can take the slot, without the scheduled sweep running.
 * Real Postgres; the engine clock is injected.
 */

const min = (n: number) => new Date(NOW.getTime() + n * 60_000);
const TEN = at(TOMORROW, 10);

let shop: TestShop;

async function row(id: string) {
  const [b] = await sql<{ status: string; cancelled_by: string | null; hold_expires_at: Date | null }[]>`
    select status, cancelled_by, hold_expires_at from public.bookings where id = ${id}
  `;
  return b;
}

async function tenIsOffered(now: Date) {
  const day = await engine.getAvailability({ shopId: shop.shopId, serviceId: shop.cut, barberId: shop.alex, date: TOMORROW, now });
  return day.slots.some((s) => s.startsAt === TEN.toISOString());
}

beforeEach(async () => {
  shop = await makeShop({ onlinePayments: true });
});
afterEach(async () => {
  await dropShop(shop);
});
afterAll(async () => {
  await sql.end();
});

describe("run-out payment holds", () => {
  it("keep the time while the hold lasts", async () => {
    await book(shop, { paymentMethod: "online" });
    expect(await tenIsOffered(min(5))).toBe(false);
    const err = await book(shop, { now: min(5) }).catch((e) => e);
    expect(isBookingError(err) && err.code).toBe("SLOT_TAKEN");
  });

  it("free the time for a new Booking without the sweep", async () => {
    const { booking: hold } = await book(shop, { paymentMethod: "online" });

    // 11 minutes later the hold has run out; nothing has swept it.
    expect(await row(hold.id)).toMatchObject({ status: "pending_payment" });
    expect(await tenIsOffered(min(11))).toBe(true);

    const { booking } = await book(shop, { now: min(11) });
    expect(booking.status).toBe("confirmed");
    expect(await row(hold.id)).toMatchObject({ status: "cancelled", cancelled_by: "system", hold_expires_at: null });
  });

  it("don't count toward the unpaid-booking limit", async () => {
    const phone = uniquePhone();
    await book(shop, { paymentMethod: "online", client: { name: "Test Client", phone }, startsAt: at(TOMORROW, 10) });
    await book(shop, { paymentMethod: "online", client: { name: "Test Client", phone }, startsAt: at(TOMORROW, 11) });

    const { booking } = await book(shop, { client: { name: "Test Client", phone }, startsAt: at(TOMORROW, 12), now: min(11) });
    expect(booking.status).toBe("confirmed");
  });
});
