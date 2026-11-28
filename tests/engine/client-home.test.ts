import { afterAll, afterEach, describe, expect, it } from "vitest";
import { at, dropShop, engine, makeShop, NOW, sql, TOMORROW, type TestShop } from "./fixtures";

/**
 * Client home data (simplified flow, step 1): the new Shop and Service fields in the
 * catalog, and each Barber's next free time. NOW is Monday 2027-01-11 09:00 in New York;
 * the fixture Barbers work every day 09:00-17:00 (break 13:00-14:00), so with the
 * 30-minute notice rule the first free time today is 09:30.
 */

const TODAY = "2027-01-11";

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

async function catalog(shop: TestShop) {
  return (await engine.getShopCatalog(shop.slug, NOW))!;
}
const nextFree = (c: Awaited<ReturnType<typeof catalog>>, barberId: string) =>
  c.barbers.find((b) => b.id === barberId)!.nextFreeAt;

describe("catalog: Client home fields", () => {
  it("returns the defaults for a new Shop and Service", async () => {
    const shop = await newShop();
    const c = await catalog(shop);
    expect(c.shop).toMatchObject({
      taglineEn: "",
      taglineEs: "",
      accent: "red",
      instagramUrl: null,
      facebookUrl: null,
      tiktokUrl: null,
      youtubeUrl: null,
      contactEmail: null,
    });
    expect(c.services.find((s) => s.id === shop.cut)).toMatchObject({ photoUrl: null, descriptionEn: "", descriptionEs: "" });
  });

  it("returns what the Owner filled in", async () => {
    const shop = await newShop();
    await sql`
      update public.shops set tagline_en = 'Fresh cuts', tagline_es = 'Cortes frescos', accent = 'teal',
        instagram_url = 'https://instagram.com/x', facebook_url = 'https://facebook.com/x',
        tiktok_url = 'https://tiktok.com/@x', youtube_url = 'https://youtube.com/@x', contact_email = 'hi@shop.test'
      where id = ${shop.shopId}
    `;
    await sql`
      update public.services set photo_url = 'https://cdn.test/cut.webp', description_en = 'A cut.', description_es = 'Un corte.'
      where id = ${shop.cut}
    `;
    const c = await catalog(shop);
    expect(c.shop).toMatchObject({
      taglineEn: "Fresh cuts",
      taglineEs: "Cortes frescos",
      accent: "teal",
      instagramUrl: "https://instagram.com/x",
      facebookUrl: "https://facebook.com/x",
      tiktokUrl: "https://tiktok.com/@x",
      youtubeUrl: "https://youtube.com/@x",
      contactEmail: "hi@shop.test",
    });
    expect(c.services.find((s) => s.id === shop.cut)).toMatchObject({
      photoUrl: "https://cdn.test/cut.webp",
      descriptionEn: "A cut.",
      descriptionEs: "Un corte.",
    });
  });

  it("refuses an unknown accent and non-https links", async () => {
    const shop = await newShop();
    await expect(sql`update public.shops set accent = 'neon' where id = ${shop.shopId}`).rejects.toThrow();
    await expect(sql`update public.shops set instagram_url = 'http://instagram.com/x' where id = ${shop.shopId}`).rejects.toThrow();
    await expect(sql`update public.services set photo_url = 'http://cdn.test/a.jpg' where id = ${shop.cut}`).rejects.toThrow();
  });
});

describe("catalog: nextFreeAt", () => {
  it("is the first free time today when today has one", async () => {
    const shop = await newShop();
    const c = await catalog(shop);
    expect(nextFree(c, shop.alex)).toBe(at(TODAY, 9, 30).toISOString());
    expect(nextFree(c, shop.blake)).toBe(at(TODAY, 9, 30).toISOString());
  });

  it("skips a Booking: the next free time comes after it", async () => {
    const shop = await newShop();
    await sql`
      insert into public.bookings (shop_id, barber_id, service_id, kind, starts_at, ends_at, blocked_until, price_cents)
      values (${shop.shopId}, ${shop.alex}, ${shop.cut}, 'walk_in', ${at(TODAY, 9)}, ${at(TODAY, 10)}, ${at(TODAY, 10)}, 3000)
    `;
    expect(nextFree(await catalog(shop), shop.alex)).toBe(at(TODAY, 10).toISOString());
  });

  it("moves to the next open day when today is full", async () => {
    const shop = await newShop();
    await sql`
      insert into public.bookings (shop_id, barber_id, service_id, kind, starts_at, ends_at, blocked_until, price_cents)
      values (${shop.shopId}, ${shop.alex}, ${shop.cut}, 'walk_in', ${at(TODAY, 9)}, ${at(TODAY, 17)}, ${at(TODAY, 17)}, 3000)
    `;
    const c = await catalog(shop);
    expect(nextFree(c, shop.alex)).toBe(at(TOMORROW, 9).toISOString());
    expect(nextFree(c, shop.blake)).toBe(at(TODAY, 9, 30).toISOString());
  });

  it("moves past closed days and days off", async () => {
    const shop = await newShop();
    await sql`insert into public.shop_closed_days (shop_id, day) values (${shop.shopId}, ${TODAY}::date)`;
    await sql`insert into public.barber_time_off (shop_id, barber_id, day) values (${shop.shopId}, ${shop.blake}, ${TOMORROW}::date)`;
    const c = await catalog(shop);
    expect(nextFree(c, shop.alex)).toBe(at(TOMORROW, 9).toISOString());
    expect(nextFree(c, shop.blake)).toBe(at("2027-01-13", 9).toISOString());
  });

  it("is null when nothing is free in the next 14 days", async () => {
    const shop = await newShop();
    await sql`delete from public.weekly_hours where barber_id = ${shop.alex}`;
    // Day 15 (2027-01-25) would be open, but it is past the 14-day window.
    await sql`
      insert into public.weekly_hours (shop_id, barber_id, weekday, start_time, end_time)
      values (${shop.shopId}, ${shop.alex}, 1, '09:00', '17:00')
    `;
    await sql`
      insert into public.barber_time_off (shop_id, barber_id, day)
      values (${shop.shopId}, ${shop.alex}, ${TODAY}::date), (${shop.shopId}, ${shop.alex}, '2027-01-18'::date)
    `;
    const c = await catalog(shop);
    expect(nextFree(c, shop.alex)).toBeNull();
    expect(nextFree(c, shop.blake)).toBe(at(TODAY, 9, 30).toISOString());
  });

  it("leaves out a Barber whose only Services are switched off (they can't be booked)", async () => {
    const shop = await newShop();
    await sql`delete from public.barber_services where barber_id = ${shop.alex} and service_id = ${shop.fade}`;
    await sql`update public.services set active = false where id = ${shop.cut}`;
    expect((await catalog(shop)).barbers.some((b) => b.id === shop.alex)).toBe(false);
  });
});
