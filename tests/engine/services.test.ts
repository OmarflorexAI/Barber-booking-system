import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isBookingError } from "@/server/booking-engine";
import { createShopAdmin } from "@/server/shop-admin";
import { dropShop, makeShop, makeUser, sql, type TestShop } from "./fixtures";

/**
 * The Services tab's one save (saveHaircut): one Shop price for every Barber's row, the
 * Barbers who do it, the details Clients see, and the show/hide switch. Real Postgres,
 * a throwaway Shop per test (Alex and Blake both do Cut and Fade at $30).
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

const base = {
  nameEn: "Cut",
  nameEs: "Corte",
  durationMin: 30,
  bufferMin: 0,
  descriptionEn: "",
  descriptionEs: "",
  photoUrl: null,
  active: true,
};

async function prices(serviceId: string) {
  const rows = await sql<{ barber_id: string; price_cents: number }[]>`
    select barber_id, price_cents from public.barber_services where service_id = ${serviceId} order by barber_id`;
  return Object.fromEntries(rows.map((r) => [r.barber_id, r.price_cents]));
}

describe("saveHaircut", () => {
  it("sets one Shop price on every Barber's row in one call", async () => {
    await sql`update public.barber_services set price_cents = 2500 where barber_id = ${shop.blake} and service_id = ${shop.cut}`;
    await admin.saveHaircut({
      userId: owner,
      shopId: shop.shopId,
      serviceId: shop.cut,
      ...base,
      priceCents: 3500,
      barberIds: [shop.alex, shop.blake],
    });
    expect(await prices(shop.cut)).toEqual({ [shop.alex]: 3500, [shop.blake]: 3500 });
    // The other Service is untouched.
    expect(await prices(shop.fade)).toEqual({ [shop.alex]: 3000, [shop.blake]: 3000 });
  });

  it("keeps each Barber's own price when no Shop price is sent", async () => {
    await sql`update public.barber_services set price_cents = 2500 where barber_id = ${shop.blake} and service_id = ${shop.cut}`;
    await admin.saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, nameEn: "Classic cut", priceCents: null, barberIds: [shop.alex, shop.blake] });
    expect(await prices(shop.cut)).toEqual({ [shop.alex]: 3000, [shop.blake]: 2500 });
    const [s] = await sql<{ name_en: string }[]>`select name_en from public.services where id = ${shop.cut}`;
    expect(s.name_en).toBe("Classic cut");
  });

  it("switches Barbers off and on; a Barber switched on gets the lowest price already set", async () => {
    await admin.saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, priceCents: null, barberIds: [shop.alex] });
    expect(await prices(shop.cut)).toEqual({ [shop.alex]: 3000 });
    await sql`update public.barber_services set price_cents = 2800 where barber_id = ${shop.alex} and service_id = ${shop.cut}`;
    await admin.saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, priceCents: null, barberIds: [shop.alex, shop.blake] });
    expect(await prices(shop.cut)).toEqual({ [shop.alex]: 2800, [shop.blake]: 2800 });
  });

  it("adds a new haircut with its details, price and Barbers, at the end of the list", async () => {
    const { serviceId } = await admin.saveHaircut({
      userId: owner,
      shopId: shop.shopId,
      nameEn: "Beard trim",
      nameEs: "",
      durationMin: 15,
      bufferMin: 5,
      descriptionEn: "  Line-up and hot towel. ",
      descriptionEs: "Perfilado y toalla caliente.",
      photoUrl: "https://example.com/beard.webp",
      active: true,
      priceCents: 1500,
      barberIds: [shop.blake],
    });
    const [s] = await sql<{ name_es: string; description_en: string; photo_url: string; sort_order: number }[]>`
      select name_es, description_en, photo_url, sort_order from public.services where id = ${serviceId}`;
    expect(s).toMatchObject({ name_es: "Beard trim", description_en: "Line-up and hot towel.", photo_url: "https://example.com/beard.webp" });
    const [{ max }] = await sql<{ max: number }[]>`select max(sort_order) as max from public.services where shop_id = ${shop.shopId}`;
    expect(s.sort_order).toBe(max);
    expect(await prices(serviceId)).toEqual({ [shop.blake]: 1500 });
  });

  it("hides and shows a haircut", async () => {
    await admin.saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, active: false, priceCents: null, barberIds: [shop.alex, shop.blake] });
    const [hidden] = await sql<{ active: boolean }[]>`select active from public.services where id = ${shop.cut}`;
    expect(hidden.active).toBe(false);
    await admin.saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, priceCents: null, barberIds: [shop.alex, shop.blake] });
    const [shown] = await sql<{ active: boolean }[]>`select active from public.services where id = ${shop.cut}`;
    expect(shown.active).toBe(true);
  });

  it("refuses a Barber switched on with no price anywhere, and changes nothing", async () => {
    const err = await admin
      .saveHaircut({ userId: owner, shopId: shop.shopId, ...base, nameEn: "Kids cut", priceCents: null, barberIds: [shop.alex] })
      .catch((e) => e);
    expect(isBookingError(err, "INVALID_INPUT")).toBe(true);
    const rows = await sql`select 1 from public.services where shop_id = ${shop.shopId} and name_en = 'Kids cut'`;
    expect(rows.length).toBe(0);
  });

  it("refuses a Barber login, another Shop's Barber and a bad price", async () => {
    const barberUser = await makeUser(shop.shopId, "barber", shop.blake);
    const asBarber = await admin
      .saveHaircut({ userId: barberUser, shopId: shop.shopId, serviceId: shop.cut, ...base, priceCents: 100, barberIds: [] })
      .catch((e) => e);
    expect(isBookingError(asBarber, "FORBIDDEN")).toBe(true);

    const other = await makeShop();
    try {
      const foreign = await admin
        .saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, priceCents: 100, barberIds: [other.alex] })
        .catch((e) => e);
      expect(isBookingError(foreign, "NOT_FOUND")).toBe(true);
    } finally {
      await dropShop(other);
    }

    const bad = await admin
      .saveHaircut({ userId: owner, shopId: shop.shopId, serviceId: shop.cut, ...base, priceCents: 12.5, barberIds: [shop.alex] })
      .catch((e) => e);
    expect(isBookingError(bad, "INVALID_INPUT")).toBe(true);
    expect(await prices(shop.cut)).toEqual({ [shop.alex]: 3000, [shop.blake]: 3000 });
  });
});
