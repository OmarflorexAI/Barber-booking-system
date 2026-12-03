import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { effectivePrice, isBookingError } from "@/server/booking-engine";
import { createShopAdmin } from "@/server/shop-admin";
import { dropShop, makeShop, makeUser, NOW, sql, TOMORROW, type TestShop } from "./fixtures";

/**
 * Offers (Services tab): one special price on one haircut, through the end of a picked day,
 * for every Barber who does it. Real Postgres, a throwaway Shop per test (Alex and Blake both
 * do Cut and Fade at $30). The clock is NOW = 2027-01-11 09:00 New York.
 */
const admin = createShopAdmin(sql);

let shop: TestShop;
let owner: string;

beforeEach(async () => {
  shop = await makeShop();
  owner = await makeUser(shop.shopId, "owner");
});
afterEach(async () => {
  await dropShop(shop);
});

type Row = { barber_id: string; price_cents: number; special_price_cents: number | null; special_ends_at: Date | null };
const rows = (serviceId: string) =>
  sql<Row[]>`select barber_id, price_cents, special_price_cents, special_ends_at from public.barber_services where service_id = ${serviceId}`;

const offer = (over: Partial<Parameters<typeof admin.setOffer>[0]> = {}) =>
  admin.setOffer({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, priceCents: 2500, endsOn: TOMORROW, now: NOW, ...over });

describe("setOffer", () => {
  it("sets the special on every Barber's row of that haircut and only that haircut", async () => {
    expect(await offer()).toEqual({ barbers: 2 });
    for (const r of await rows(shop.cut)) {
      expect(r.special_price_cents).toBe(2500);
      // Through the end of Jan 12 in New York: the next local midnight (05:00 UTC in winter).
      expect(r.special_ends_at?.toISOString()).toBe("2027-01-13T05:00:00.000Z");
    }
    for (const r of await rows(shop.fade)) expect(r.special_price_cents).toBeNull();
  });

  it("is what the booking engine charges while it lasts, and the regular price after", async () => {
    await offer();
    const [r] = await rows(shop.cut);
    const during = effectivePrice(r, NOW);
    expect(during.priceCents).toBe(2500);
    expect(during.regularPriceCents).toBe(3000);
    expect(effectivePrice(r, new Date("2027-01-13T05:00:01Z")).priceCents).toBe(3000);
  });

  it("replaces an earlier Offer (edit) and allows a free haircut", async () => {
    await offer();
    await offer({ priceCents: 0, endsOn: "2027-01-20" });
    for (const r of await rows(shop.cut)) {
      expect(r.special_price_cents).toBe(0);
      expect(r.special_ends_at?.toISOString()).toBe("2027-01-21T05:00:00.000Z");
    }
  });

  it("accepts today and +365 days, rejects yesterday and +366", async () => {
    await offer({ endsOn: "2027-01-11" });
    await offer({ endsOn: "2028-01-11" });
    for (const endsOn of ["2027-01-10", "2028-01-12"]) {
      await expect(offer({ endsOn })).rejects.toMatchObject({ code: "INVALID_INPUT", details: { reason: "OFFER_DATE" } });
    }
    await expect(offer({ endsOn: "soon" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("rejects a price that is not lower than every Barber's regular price, saving nothing", async () => {
    await sql`update public.barber_services set price_cents = 2000 where barber_id = ${shop.blake} and service_id = ${shop.cut}`;
    await expect(offer({ priceCents: 2000 })).rejects.toMatchObject({
      code: "INVALID_INPUT",
      details: { reason: "OFFER_NOT_LOWER", lowestRegularCents: 2000 },
    });
    await expect(offer({ priceCents: 3000 })).rejects.toMatchObject({ details: { reason: "OFFER_NOT_LOWER" } });
    for (const r of await rows(shop.cut)) expect(r.special_price_cents).toBeNull();
    await offer({ priceCents: 1500 });
    for (const r of await rows(shop.cut)) expect(r.special_price_cents).toBe(1500);
  });

  it("rejects bad prices", async () => {
    for (const priceCents of [-1, 2500.5, 2_000_000]) {
      await expect(offer({ priceCents })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
  });

  it("is Owner only, and only for this Shop's haircuts", async () => {
    const barberUser = await makeUser(shop.shopId, "barber", shop.alex);
    await expect(offer({ userId: barberUser })).rejects.toSatisfy((e) => isBookingError(e, "FORBIDDEN"));
    const other = await makeShop();
    try {
      await expect(offer({ serviceId: other.cut })).rejects.toSatisfy((e) => isBookingError(e, "NOT_FOUND"));
      for (const r of await rows(other.cut)) expect(r.special_price_cents).toBeNull();
    } finally {
      await dropShop(other);
    }
  });
});

describe("endOffer", () => {
  it("clears the special on every Barber's row, leaving prices and other haircuts alone", async () => {
    await offer();
    await offer({ serviceId: shop.fade, priceCents: 2000 });
    await admin.endOffer({ userId: owner, shopId: shop.shopId, serviceId: shop.cut });
    for (const r of await rows(shop.cut)) {
      expect(r.special_price_cents).toBeNull();
      expect(r.special_ends_at).toBeNull();
      expect(r.price_cents).toBe(3000);
    }
    for (const r of await rows(shop.fade)) expect(r.special_price_cents).toBe(2000);
  });

  it("is Owner only", async () => {
    await offer();
    const barberUser = await makeUser(shop.shopId, "barber", shop.alex);
    await expect(admin.endOffer({ userId: barberUser, shopId: shop.shopId, serviceId: shop.cut })).rejects.toSatisfy((e) =>
      isBookingError(e, "FORBIDDEN"),
    );
    for (const r of await rows(shop.cut)) expect(r.special_price_cents).toBe(2500);
  });
});
