import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createReviews, shortAuthorName } from "@/server/reviews";
import { at, book, dropShop, makeShop, makeUser, NOW, sql, TOMORROW, uniquePhone, type TestShop } from "./fixtures";

/**
 * Client reviews (W4): only a Client with a real, finished Booking can review it, once,
 * through the /m manage link, up to 60 days after the visit. Owners can hide reviews.
 */

const reviews = createReviews(sql);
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

const DAY = 24 * 60 * 60 * 1000;
/** The default test Booking is tomorrow 10:00-10:30 New York. */
const ENDS = at(TOMORROW, 10, 30);
const AFTER = new Date(ENDS.getTime() + 60 * 60 * 1000);

const setStatus = (id: string, status: string) =>
  status === "cancelled"
    ? sql`update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'client' where id = ${id}`
    : sql`update public.bookings set status = ${status} where id = ${id}`;

const bookAs = (shop: TestShop, name: string, over: Parameters<typeof book>[1] = {}) =>
  book(shop, { client: { name, phone: uniquePhone() }, ...over });

describe("review eligibility", () => {
  it("returns null for an unknown token", async () => {
    expect(await reviews.getReviewForToken("nope", AFTER)).toBeNull();
  });

  it("is closed before the visit ends", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    expect(await reviews.getReviewForToken(manageToken, NOW)).toEqual({ canReview: false, review: null });
    expect(await reviews.getReviewForToken(manageToken, new Date(ENDS.getTime() - 60_000))).toMatchObject({ canReview: false });
    await expect(reviews.leaveReview({ token: manageToken, rating: 5, body: "", now: NOW })).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
    });
  });

  it("opens for a confirmed Booking once it has ended", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    expect(await reviews.getReviewForToken(manageToken, ENDS)).toEqual({ canReview: true, review: null });
  });

  it("opens for an arrived Booking, even before its end time", async () => {
    const shop = await newShop();
    const { booking, manageToken } = await book(shop);
    await setStatus(booking.id, "arrived");
    expect(await reviews.getReviewForToken(manageToken, NOW)).toMatchObject({ canReview: true });
  });

  it.each(["cancelled", "no_show"])("stays closed for a %s Booking", async (status) => {
    const shop = await newShop();
    const { booking, manageToken } = await book(shop);
    await setStatus(booking.id, status);
    expect(await reviews.getReviewForToken(manageToken, AFTER)).toMatchObject({ canReview: false });
    await expect(reviews.leaveReview({ token: manageToken, rating: 4, body: "", now: AFTER })).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
    });
  });

  it("stays closed for a Walk-in", async () => {
    const shop = await newShop();
    const { booking, manageToken } = await book(shop);
    await sql`update public.bookings set kind = 'walk_in', status = 'arrived' where id = ${booking.id}`;
    expect(await reviews.getReviewForToken(manageToken, AFTER)).toMatchObject({ canReview: false });
  });

  it("closes 60 days after the visit", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    expect(await reviews.getReviewForToken(manageToken, new Date(ENDS.getTime() + 60 * DAY))).toMatchObject({ canReview: true });
    const late = new Date(ENDS.getTime() + 60 * DAY + 60_000);
    expect(await reviews.getReviewForToken(manageToken, late)).toMatchObject({ canReview: false });
    await expect(reviews.leaveReview({ token: manageToken, rating: 5, body: "", now: late })).rejects.toMatchObject({
      code: "REVIEW_NOT_ALLOWED",
    });
  });
});

describe("leaving a review", () => {
  it("rejects a bad rating or a long text, and an unknown token", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    for (const rating of [0, 6, 3.5, Number.NaN]) {
      await expect(reviews.leaveReview({ token: manageToken, rating, body: "", now: AFTER })).rejects.toMatchObject({
        code: "REVIEW_INVALID",
      });
    }
    await expect(
      reviews.leaveReview({ token: manageToken, rating: 5, body: "x".repeat(281), now: AFTER }),
    ).rejects.toMatchObject({ code: "REVIEW_INVALID" });
    await expect(reviews.leaveReview({ token: "nope", rating: 5, body: "", now: AFTER })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("stores the cleaned text and shows it back; a second review is refused", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    // 280 characters after collapsing whitespace is fine even if the raw text is longer.
    const body = `  Best   fade\n\nin the Bronx  ${"!".repeat(257)}  `;
    await reviews.leaveReview({ token: manageToken, rating: 5, body, now: AFTER });
    const got = await reviews.getReviewForToken(manageToken, AFTER);
    expect(got?.canReview).toBe(false);
    expect(got?.review).toMatchObject({ rating: 5, body: `Best fade in the Bronx ${"!".repeat(257)}` });
    expect(got?.review?.body).toHaveLength(280);
    expect(got?.review?.createdAt.getTime()).toBe(AFTER.getTime());

    await expect(reviews.leaveReview({ token: manageToken, rating: 3, body: "again", now: AFTER })).rejects.toMatchObject({
      code: "REVIEW_EXISTS",
    });
  });

  it("refuses the duplicate on a race (unique index)", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    const results = await Promise.allSettled([
      reviews.leaveReview({ token: manageToken, rating: 5, body: "one", now: AFTER }),
      reviews.leaveReview({ token: manageToken, rating: 4, body: "two", now: AFTER }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "REVIEW_EXISTS" });
  });
});

describe("listing and hiding", () => {
  it("lists visible reviews with text, newest first, only for that Shop", async () => {
    const shop = await newShop();
    const other = await newShop();
    const a = await bookAs(shop, "Marcus Taylor");
    const b = await bookAs(shop, "Ana", { startsAt: at(TOMORROW, 11), barberId: shop.blake, serviceId: shop.fade });
    const c = await book(shop, { startsAt: at(TOMORROW, 12) });
    const d = await book(shop, { startsAt: at(TOMORROW, 14) });
    const o = await book(other);
    const later = new Date(AFTER.getTime() + 5 * 60 * 60 * 1000);

    await reviews.leaveReview({ token: a.manageToken, rating: 5, body: "Clean lines", now: AFTER });
    await reviews.leaveReview({ token: b.manageToken, rating: 4, body: "Quick and friendly", now: later });
    await reviews.leaveReview({ token: c.manageToken, rating: 5, body: "   ", now: later }); // no text: not listed
    await reviews.leaveReview({ token: d.manageToken, rating: 2, body: "Meh", now: later });
    await reviews.leaveReview({ token: o.manageToken, rating: 5, body: "Other shop", now: AFTER });

    const owner = await makeUser(shop.shopId, "owner");
    const all = await reviews.listReviewsForOwner({ userId: owner, shopId: shop.shopId });
    expect(all).toHaveLength(4);
    const hideMe = all.find((r) => r.body === "Meh")!;
    await reviews.setReviewHidden({ userId: owner, shopId: shop.shopId, reviewId: hideMe.id, hidden: true });

    const list = await reviews.listShopReviews({ shopId: shop.shopId });
    expect(list.map((r) => r.body)).toEqual(["Quick and friendly", "Clean lines"]);
    expect(list[0]).toMatchObject({
      authorName: "Ana",
      barberName: "Blake",
      barberPhotoUrl: null,
      serviceName: { en: "Fade", es: "Fade" },
      rating: 4,
    });
    expect(list[1]).toMatchObject({ authorName: "Marcus T.", barberName: "Alex", serviceName: { en: "Cut", es: "Cut" } });
    expect(await reviews.listShopReviews({ shopId: shop.shopId, limit: 1 })).toHaveLength(1);

    // Hidden ones stay in the Owner's list, flagged.
    const again = await reviews.listReviewsForOwner({ userId: owner, shopId: shop.shopId });
    expect(again.find((r) => r.id === hideMe.id)?.hidden).toBe(true);

    // A Shop that isn't active shows nothing.
    await sql`update public.shops set status = 'suspended' where id = ${shop.shopId}`;
    expect(await reviews.listShopReviews({ shopId: shop.shopId })).toEqual([]);
  });

  it("only the Shop's Owner can list all or hide, and only that Shop's reviews", async () => {
    const shop = await newShop();
    const other = await newShop();
    const { manageToken } = await book(shop);
    const o = await book(other);
    await reviews.leaveReview({ token: manageToken, rating: 5, body: "Great", now: AFTER });
    await reviews.leaveReview({ token: o.manageToken, rating: 5, body: "Elsewhere", now: AFTER });

    const owner = await makeUser(shop.shopId, "owner");
    const barber = await makeUser(shop.shopId, "barber", shop.alex);
    const otherOwner = await makeUser(other.shopId, "owner");
    const [mine] = await reviews.listReviewsForOwner({ userId: owner, shopId: shop.shopId });
    const [theirs] = await reviews.listReviewsForOwner({ userId: otherOwner, shopId: other.shopId });

    await expect(reviews.listReviewsForOwner({ userId: barber, shopId: shop.shopId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      reviews.setReviewHidden({ userId: barber, shopId: shop.shopId, reviewId: mine.id, hidden: true }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      reviews.setReviewHidden({ userId: otherOwner, shopId: shop.shopId, reviewId: mine.id, hidden: true }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Own Shop, but a review of another Shop: not found.
    await expect(
      reviews.setReviewHidden({ userId: owner, shopId: shop.shopId, reviewId: theirs.id, hidden: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await reviews.setReviewHidden({ userId: owner, shopId: shop.shopId, reviewId: mine.id, hidden: true });
    expect(await reviews.listShopReviews({ shopId: shop.shopId })).toEqual([]);
    await reviews.setReviewHidden({ userId: owner, shopId: shop.shopId, reviewId: mine.id, hidden: false });
    expect(await reviews.listShopReviews({ shopId: shop.shopId })).toHaveLength(1);
  });
});

describe("shortAuthorName", () => {
  it("keeps the first name and the last initial", () => {
    expect(shortAuthorName("Marcus Taylor")).toBe("Marcus T.");
    expect(shortAuthorName("  josé  luis  ramírez ")).toBe("josé R.");
    expect(shortAuthorName("Ana")).toBe("Ana");
    expect(shortAuthorName("")).toBeNull();
    expect(shortAuthorName("Blocked number")).toBeNull();
  });
});
