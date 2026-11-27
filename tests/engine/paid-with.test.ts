import { afterAll, afterEach, describe, expect, it } from "vitest";
import { book, dropShop, engine, makeShop, makeUser, NOW, sql, type TestShop } from "./fixtures";

/**
 * Simplified flow step 3 (Owner Home): marking a Booking Done records how it was paid
 * (cash, Zelle or card). A Booking paid online is always card. Undo and no-show clear it,
 * and the database refuses a method on any Booking that is not Done.
 */

const shops: TestShop[] = [];
async function newShop() {
  const s = await makeShop();
  shops.push(s);
  return s;
}
afterEach(async () => {
  for (const s of shops.splice(0)) await dropShop(s);
});
afterAll(async () => {
  await sql.end();
});

const storedPaidWith = async (bookingId: string) =>
  (await sql<{ paid_with: string | null }[]>`select paid_with from public.bookings where id = ${bookingId}`)[0].paid_with;

/** Stand-in for a confirmed online payment (the webhook path is covered in payments.test.ts). */
const markPaidOnline = (bookingId: string) =>
  sql`update public.bookings set payment_method = 'online', payment_status = 'paid' where id = ${bookingId}`;

describe("payment method on a Done Booking", () => {
  it("records cash when marked Done with cash", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    const done = await engine.setAttendance({ userId: owner, bookingId: booking.id, status: "arrived", paidWith: "cash" });
    expect(done.status).toBe("arrived");
    expect(done.paidWith).toBe("cash");
    expect(await storedPaidWith(booking.id)).toBe("cash");
  });

  it("leaves the method empty on a quick tap, and staff can add it later", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    await engine.setAttendance({ userId: owner, bookingId: booking.id, status: "arrived" });
    expect(await storedPaidWith(booking.id)).toBeNull();
    const later = await engine.setPaidWith({ userId: owner, bookingId: booking.id, paidWith: "zelle" });
    expect(later.paidWith).toBe("zelle");
  });

  it("forces card on a Booking paid online, whatever was picked", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    await markPaidOnline(booking.id);
    const done = await engine.setAttendance({ userId: owner, bookingId: booking.id, status: "arrived", paidWith: "cash" });
    expect(done.paidWith).toBe("card");
  });

  it("keeps no-show without a method", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    await engine.setAttendance({ userId: owner, bookingId: booking.id, status: "no_show", paidWith: "cash" });
    expect(await storedPaidWith(booking.id)).toBeNull();
  });

  it("refuses setPaidWith on a Booking that is not Done", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    await expect(engine.setPaidWith({ userId: owner, bookingId: booking.id, paidWith: "cash" })).rejects.toMatchObject({
      code: "BOOKING_NOT_ACTIVE",
    });
  });

  it("refuses changing an online-paid Booking away from card", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    await markPaidOnline(booking.id);
    await engine.setAttendance({ userId: owner, bookingId: booking.id, status: "arrived" });
    await expect(engine.setPaidWith({ userId: owner, bookingId: booking.id, paidWith: "zelle" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect(await storedPaidWith(booking.id)).toBe("card");
  });

  it("clears the method on undo", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const { booking } = await book(shop);
    await engine.setAttendance({ userId: owner, bookingId: booking.id, status: "arrived", paidWith: "cash" });
    const undone = await engine.undoAttendance({ userId: owner, bookingId: booking.id });
    expect(undone.status).toBe("confirmed");
    expect(undone.paidWith).toBeNull();
  });

  it("logs a Walk-in without a method, lets staff add one, and clears it when removed", async () => {
    const shop = await newShop();
    const owner = await makeUser(shop.shopId, "owner");
    const walkIn = await engine.logWalkIn({ userId: owner, shopId: shop.shopId, barberId: shop.blake, serviceId: shop.cut, now: NOW });
    expect(walkIn.paidWith).toBeNull();
    await engine.setPaidWith({ userId: owner, bookingId: walkIn.id, paidWith: "cash" });
    await engine.removeWalkIn({ userId: owner, bookingId: walkIn.id, now: NOW });
    expect(await storedPaidWith(walkIn.id)).toBeNull();
  });

  it("is refused by the database on a Booking that is not Done", async () => {
    const shop = await newShop();
    const { booking } = await book(shop);
    await expect(sql`update public.bookings set paid_with = 'cash' where id = ${booking.id}`).rejects.toThrow();
    await expect(sql`update public.bookings set status = 'arrived', paid_with = 'venmo' where id = ${booking.id}`).rejects.toThrow();
  });
});
