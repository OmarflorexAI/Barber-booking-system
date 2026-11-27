import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { chooseBarber, chooseHaircut, confirmButton, pickFirstTime } from "./booking-helpers";

config({ path: ".env.local", quiet: true });

/**
 * Bug: on /b/demo-shop, clicking "Book now" did nothing for a real user. On the one-screen
 * booking the same button is "Confirm for <time>" (or "Pay at the shop" when the Shop takes cards).
 * A Client must always see an outcome after pressing it: the confirmation or a message.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
const TAG = `E2E BookNow ${Date.now()}`;

test.afterAll(async () => {
  // Outbox rows point at the Booking with "on delete set null": remove them first, or they
  // would be left behind with no Booking and could never be processed.
  await sql`
    delete from public.outbox where booking_id in (
      select b.id from public.bookings b join public.clients c on c.id = b.client_id where c.name like ${`${TAG}%`})`;
  await sql`delete from public.clients where name like ${`${TAG}%`}`;
  await sql.end();
});

async function toDetails(page: Page) {
  await page.goto("/b/demo-shop/book");
  await chooseHaircut(page, /^Haircut\b/);
  await chooseBarber(page, /Dre/);
  await pickFirstTime(page);
}

for (const [i, viewport] of ([null, { width: 1280, height: 800 }, { width: 360, height: 560 }] as const).entries()) {
  test(`pressing Confirm right away always shows an outcome (${viewport ? `${viewport.width}x${viewport.height}` : "Pixel 7"})`, async ({ page }) => {
    if (viewport) await page.setViewportSize(viewport);
    const logs: string[] = [];
    page.on("console", (m) => m.type() === "error" && logs.push(`console: ${m.text()}`));
    page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));

    await toDetails(page);
    await page.getByLabel("Your name").fill(`${TAG} ${viewport ? "d" : "p"}`);
    await page.getByLabel("Mobile phone").fill(`(718) 555-01${70 + i}`);
    // The button is sticky in thumb reach; no waiting for the bot check (the test key passes at once).
    await expect(confirmButton(page)).toBeInViewport();
    await confirmButton(page).click();

    const booked = page.getByRole("heading", { name: "You're booked" });
    const alert = page.locator("main [role=alert]");
    await expect(booked.or(alert), `no outcome shown. ${logs.join(" | ")}`).toBeVisible({ timeout: 15_000 });
    // The user's symptom: the outcome must be on screen where they are looking, not scrolled away.
    await expect(booked.or(alert)).toBeInViewport();
    // A real Client who presses Book now as soon as the form is filled gets booked, not a bot-check error.
    await expect(booked).toBeVisible();
    // The manage link is on screen as a button, and the page never scrolls sideways.
    await expect(page.getByRole("link", { name: "Change or cancel" })).toHaveAttribute("href", /^\/m\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("after an error, pressing again gets a fresh bot check and books", async ({ page }) => {
  await toDetails(page);
  await page.getByLabel("Your name").fill(`${TAG} retry`);
  await page.getByLabel("Mobile phone").fill("555-0000"); // not a real number: the engine says so
  const button = confirmButton(page);
  await expect(button).toBeEnabled({ timeout: 20_000 });
  await button.click();
  await expect(page.locator("main [role=alert]")).toBeVisible();
  // The used token is dropped: the button waits for the new widget's token before it can be pressed.
  await page.getByLabel("Mobile phone").fill("(718) 555-0179");
  await expect(button).toBeEnabled({ timeout: 20_000 });
  await button.click();
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible({ timeout: 15_000 });
});
