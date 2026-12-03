import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { at, book, dropShop, dropUser, engine, makeLoneUser, makeShop, makeUser, NOW, sql, TOMORROW, uniquePhone, type TestShop } from "./fixtures";

/**
 * Staff rules that differ from the Client's:
 * - a phone booking or a move made by staff may start any time from now up to 365 days ahead
 *   (Clients keep 30 minutes to 30 days), and only a checked staff user gets that window;
 * - a staff edit that makes a Booking longer must still fit the Barber's hours and break;
 * - an online hold that ran out never blocks a Walk-in, an edit or a move.
 * Real Postgres; the engine clock is injected (NOW = Mon 2027-01-11 09:00 New York).
 */

const TODAY = "2027-01-11";
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);

let shop: TestShop;
let owner: string;

beforeEach(async () => {
  shop = await makeShop({ onlinePayments: true });
  owner = await makeUser(shop.shopId, "owner");
});
afterEach(async () => {
  await dropShop(shop);
});
afterAll(async () => {
  await sql.end();
});

const staffBook = (over: Partial<Parameters<typeof engine.createBooking>[0]> = {}) =>
  engine.createBooking({
    shopId: shop.shopId,
    serviceId: shop.cut,
    barberId: shop.alex,
    startsAt: at(TOMORROW, 10),
    client: { name: "Phone Client", phone: uniquePhone() },
    paymentMethod: "in_person",
    bookedBy: owner,
    now: NOW,
    ...over,
  });

async function status(id: string) {
  const [b] = await sql<{ status: string; cancelled_by: string | null }[]>`
    select status, cancelled_by from public.bookings where id = ${id}
  `;
  return b;
}

describe("staff booking window", () => {
  it("lets staff book 10 minutes out and 60 days out, where a Client can't", async () => {
    const soon = at(TODAY, 9, 15);
    const now = min(5); // 09:05, ten minutes before
    const later = at("2027-03-12", 10); // 60 days ahead

    await expect(book(shop, { startsAt: soon, now })).rejects.toMatchObject({ code: "OUTSIDE_WINDOW" });
    await expect(book(shop, { startsAt: later })).rejects.toMatchObject({ code: "OUTSIDE_WINDOW" });

    expect((await staffBook({ startsAt: soon, now })).booking.status).toBe("confirmed");
    expect((await staffBook({ startsAt: later })).booking.status).toBe("confirmed");
  });

  it("still refuses staff a time in the past or over a year ahead", async () => {
    await expect(staffBook({ startsAt: at(TODAY, 8, 45) })).rejects.toMatchObject({ code: "OUTSIDE_WINDOW" });
    await expect(staffBook({ startsAt: at("2028-01-12", 10) })).rejects.toMatchObject({ code: "OUTSIDE_WINDOW" });
  });

  it("offers the staff window only to a checked staff user; the public path keeps Client rules", async () => {
    const q = { shopId: shop.shopId, serviceId: shop.cut, barberId: shop.alex, now: NOW };
    const has = (slots: { startsAt: string }[], d: Date) => slots.some((s) => s.startsAt === d.toISOString());

    const pub = await engine.getAvailability({ ...q, date: TODAY });
    expect(has(pub.slots, at(TODAY, 9, 15))).toBe(false);
    expect(has(pub.slots, at(TODAY, 9, 30))).toBe(true);
    expect((await engine.getAvailability({ ...q, date: "2027-03-12" })).slots).toEqual([]);

    const staff = await engine.getAvailability({ ...q, date: TODAY, staffUserId: owner });
    expect(has(staff.slots, at(TODAY, 9, 15))).toBe(true);
    expect(has((await engine.getAvailability({ ...q, date: "2027-03-12", staffUserId: owner })).slots, at("2027-03-12", 10))).toBe(true);

    const stranger = await makeLoneUser();
    try {
      await expect(engine.getAvailability({ ...q, date: TODAY, staffUserId: stranger })).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await dropUser(stranger);
    }
  });

  it("lets staff move a Booking 60 days out, where the Client can't", async () => {
    const { booking, manageToken } = await staffBook();
    const later = at("2027-03-12", 11);
    await expect(
      engine.rescheduleBooking({ actor: { kind: "client", token: manageToken }, newStartsAt: later, now: NOW }),
    ).rejects.toMatchObject({ code: "OUTSIDE_WINDOW" });
    const moved = await engine.rescheduleBooking({ actor: { kind: "staff", userId: owner }, bookingId: booking.id, newStartsAt: later, now: NOW });
    expect(moved.startsAt).toEqual(later);
  });
});

describe("staff edit keeps the Barber's hours", () => {
  const edit = (bookingId: string, serviceId: string, now = NOW) => engine.editBookingAsStaff({ userId: owner, bookingId, serviceId, now });

  it("refuses a longer Service that would run into the break", async () => {
    const { booking } = await staffBook({ startsAt: at(TOMORROW, 12, 30) }); // Cut ends 13:00; Fade blocks to 13:15
    await expect(edit(booking.id, shop.fade)).rejects.toMatchObject({ code: "OUTSIDE_HOURS" });
  });

  it("refuses a longer Service that would run past closing", async () => {
    const { booking } = await staffBook({ startsAt: at(TOMORROW, 16, 30) }); // closes 17:00
    await expect(edit(booking.id, shop.fade)).rejects.toMatchObject({ code: "OUTSIDE_HOURS" });
  });

  it("allows a longer Service that still fits", async () => {
    const { booking } = await staffBook({ startsAt: at(TOMORROW, 10) });
    const updated = await edit(booking.id, shop.fade);
    expect(updated.serviceId).toBe(shop.fade);
  });

  it("still lets a Walk-in run past closing (the Barber finishes the cut)", async () => {
    const walkIn = await engine.logWalkIn({
      userId: owner,
      shopId: shop.shopId,
      barberId: shop.alex,
      serviceId: shop.cut,
      startsAt: at(TODAY, 16, 45),
      now: at(TODAY, 16, 45),
    });
    const updated = await engine.editBookingAsStaff({ userId: owner, bookingId: walkIn.id, serviceId: shop.fade, now: at(TODAY, 16, 50) });
    expect(updated.serviceId).toBe(shop.fade);
  });
});

describe("a run-out online hold never blocks staff", () => {
  it("a Walk-in takes its time", async () => {
    const { booking: hold } = await book(shop, { paymentMethod: "online", startsAt: at(TODAY, 10) });
    const base = { userId: owner, shopId: shop.shopId, barberId: shop.alex, serviceId: shop.cut, startsAt: at(TODAY, 10) };

    await expect(engine.logWalkIn({ ...base, now: min(5) })).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    const walkIn = await engine.logWalkIn({ ...base, now: min(11) });
    expect(walkIn.status).toBe("arrived");
    expect(await status(hold.id)).toMatchObject({ status: "cancelled", cancelled_by: "system" });
  });

  it("a staff edit that grows into it goes through", async () => {
    const { booking } = await staffBook({ startsAt: at(TOMORROW, 10) });
    const { booking: hold } = await book(shop, { paymentMethod: "online", startsAt: at(TOMORROW, 10, 30) });

    await expect(engine.editBookingAsStaff({ userId: owner, bookingId: booking.id, serviceId: shop.fade, now: min(5) })).rejects.toMatchObject({
      code: "SLOT_TAKEN",
    });
    const updated = await engine.editBookingAsStaff({ userId: owner, bookingId: booking.id, serviceId: shop.fade, now: min(11) });
    expect(updated.serviceId).toBe(shop.fade);
    expect(await status(hold.id)).toMatchObject({ status: "cancelled", cancelled_by: "system" });
  });

  it("a staff move onto it goes through", async () => {
    const { booking } = await staffBook({ startsAt: at(TOMORROW, 10) });
    const { booking: hold } = await book(shop, { paymentMethod: "online", startsAt: at(TOMORROW, 11) });

    const moved = await engine.rescheduleBooking({ actor: { kind: "staff", userId: owner }, bookingId: booking.id, newStartsAt: at(TOMORROW, 11), now: min(11) });
    expect(moved.startsAt).toEqual(at(TOMORROW, 11));
    expect(await status(hold.id)).toMatchObject({ status: "cancelled", cancelled_by: "system" });
  });
});
