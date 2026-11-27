import { afterAll, afterEach, describe, expect, it } from "vitest";
import { cleanNote } from "@/server/booking-engine";
import { book, dropShop, engine, makeShop, NOW, sql, type TestShop } from "./fixtures";

/**
 * Simplified flow step 2: the Client's note on a Booking (R14) and the Shop accent on
 * the manage link (R39). A note is trimmed, control characters are stripped, and a note
 * still over 200 characters after cleaning is rejected (INVALID_INPUT), not cut.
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

const storedNote = async (bookingId: string) =>
  (await sql<{ client_note: string }[]>`select client_note from public.bookings where id = ${bookingId}`)[0].client_note;

describe("Client note on a Booking", () => {
  it("is empty when the Client writes none", async () => {
    const shop = await newShop();
    const { booking, manageToken } = await book(shop);
    expect(await storedNote(booking.id)).toBe("");
    expect((await engine.getBookingByToken(manageToken, NOW))!.clientNote).toBe("");
  });

  it("is stored trimmed, with control characters stripped, and returned on the manage link", async () => {
    const shop = await newShop();
    const { booking, manageToken } = await book(shop, { note: "  Fade on the sides,\n\tfirst time here\u0007  " });
    expect(await storedNote(booking.id)).toBe("Fade on the sides, first time here");
    expect((await engine.getBookingByToken(manageToken, NOW))!.clientNote).toBe("Fade on the sides, first time here");
  });

  it("accepts exactly 200 characters and rejects more", async () => {
    const shop = await newShop();
    const { booking } = await book(shop, { note: "a".repeat(200) });
    expect(await storedNote(booking.id)).toHaveLength(200);
    await expect(book(shop, { note: "b".repeat(201), startsAt: new Date(booking.endsAt) })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("counts the length after cleaning", () => {
    expect(cleanNote(`  ${"c".repeat(200)}  \n`)).toHaveLength(200);
    expect(cleanNote(undefined)).toBe("");
    expect(cleanNote("a\u0000b\u007fc")).toBe("abc");
  });

  it("is capped at 200 characters in the database too", async () => {
    const shop = await newShop();
    const { booking } = await book(shop);
    await expect(sql`update public.bookings set client_note = ${"d".repeat(201)} where id = ${booking.id}`).rejects.toThrow();
  });
});

describe("manage link: Shop accent", () => {
  it("returns the default accent, then the one the Owner picked", async () => {
    const shop = await newShop();
    const { manageToken } = await book(shop);
    expect((await engine.getBookingByToken(manageToken, NOW))!.accent).toBe("red");
    await sql`update public.shops set accent = 'teal' where id = ${shop.shopId}`;
    expect((await engine.getBookingByToken(manageToken, NOW))!.accent).toBe("teal");
  });
});
