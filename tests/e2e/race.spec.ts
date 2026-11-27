import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Journey 3 from the PRD: two Clients race for the same Slot.
 * Exactly one is booked; the other is told the time was taken and sees fresh times.
 * Runs against the demo Shop (supabase/seed.sql) and removes its own Bookings afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
const TAG = `E2E Race ${Date.now()}`;

test.afterAll(async () => {
  // Outbox rows point at the Booking with "on delete set null": remove them first, or they
  // would be left behind with no Booking and could never be processed.
  await sql`
    delete from public.outbox where booking_id in (
      select b.id from public.bookings b join public.clients c on c.id = b.client_id where c.name like ${`${TAG}%`})`;
  await sql`delete from public.clients where name like ${`${TAG}%`}`;
  await sql.end();
});

/** One-screen booking: pick the barber and the Haircut; the first day with free times opens by itself. */
async function goToFirstFreeSlot(page: Page, barber: string) {
  await page.goto("/b/demo-shop/book");
  await page.getByRole("button", { name: "Change barber" }).click();
  await page.getByRole("list", { name: "Choose your barber" }).getByRole("button", { name: new RegExp(`^${barber}\\b`) }).click();
  await page.getByRole("list", { name: "Choose a haircut" }).getByRole("button", { name: /^Haircut\b/ }).first().click();
  const slot = page.getByRole("region", { name: "Time" }).getByRole("button", { name: /^\d{1,2}:\d{2}\s?(AM|PM)$/ }).first();
  await expect(slot).toBeVisible();
  return (await slot.textContent())!.trim();
}

test("two Clients race for one Slot: exactly one gets it", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();

  const timeA = await goToFirstFreeSlot(a, "Carlos");
  const timeB = await goToFirstFreeSlot(b, "Carlos");
  expect(timeB).toBe(timeA);

  for (const [page, n] of [[a, 1], [b, 2]] as const) {
    await page.getByRole("button", { name: timeA, exact: true }).click();
    await page.getByLabel("Your name").fill(`${TAG} ${n}`);
    await page.getByLabel("Mobile phone").fill(`(718) 555-0${100 + n}`);
  }
  // Let the bot check (Cloudflare's always-pass test key) issue its tokens.
  await a.waitForTimeout(3000);

  const confirm = (p: Page) => p.getByRole("group", { name: "Your booking" }).getByRole("button", { name: /^Confirm for / });
  await Promise.all([confirm(a).click(), confirm(b).click()]);

  const booked = (p: Page) => p.getByRole("heading", { name: "You're booked" });
  const taken = (p: Page) => p.getByText("That time was just taken. Please pick another.");
  await expect(booked(a).or(taken(a))).toBeVisible();
  await expect(booked(b).or(taken(b))).toBeVisible();

  const results = [await booked(a).isVisible(), await booked(b).isVisible()];
  expect(results.filter(Boolean)).toHaveLength(1);

  // The loser stays on the screen and the taken time is gone from the fresh list.
  const loser = results[0] ? b : a;
  await expect(loser.getByRole("button", { name: timeA, exact: true })).toHaveCount(0);
});
