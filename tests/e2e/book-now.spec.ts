import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Bug: on /b/demo-shop, clicking the book button did nothing for a real user.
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

/** One-screen booking: pick the barber and the Haircut; the first day with free times opens by itself. */
async function toDetails(page: Page, barber: string) {
  await page.goto("/b/demo-shop/book");
  await page.getByRole("button", { name: "Change barber" }).click();
  await page.getByRole("list", { name: "Choose your barber" }).getByRole("button", { name: new RegExp(`^${barber}\\b`) }).click();
  await page.getByRole("list", { name: "Choose a haircut" }).getByRole("button", { name: /^Haircut\b/ }).first().click();
  const slot = page.getByRole("region", { name: "Time" }).getByRole("button", { name: /^\d{1,2}:\d{2}\s?(AM|PM)$/ }).first();
  await expect(slot).toBeVisible();
  await slot.click();
}

for (const [i, viewport] of ([null, { width: 1280, height: 800 }, { width: 360, height: 560 }] as const).entries()) {
  test(`pressing Confirm right away always shows an outcome (${viewport ? `${viewport.width}x${viewport.height}` : "Pixel 7"})`, async ({ page }) => {
    if (viewport) await page.setViewportSize(viewport);
    const logs: string[] = [];
    page.on("console", (m) => m.type() === "error" && logs.push(`console: ${m.text()}`));
    page.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));

    await toDetails(page, "Dre");
    await page.getByLabel("Your name").fill(`${TAG} ${viewport ? "d" : "p"}`);
    await page.getByLabel("Mobile phone").fill(`(718) 555-01${70 + i}`);
    await page.getByRole("group", { name: "Your booking" }).getByRole("button", { name: /^Confirm for / }).click(); // no waiting for the bot check

    const booked = page.getByRole("heading", { name: "You're booked" });
    const alert = page.locator("main [role=alert]");
    await expect(booked.or(alert), `no outcome shown. ${logs.join(" | ")}`).toBeVisible({ timeout: 15_000 });
    // The user's symptom: the outcome must be on screen where they are looking, not scrolled away.
    await expect(booked.or(alert)).toBeInViewport();
    // A real Client who presses Confirm as soon as the form is filled gets booked, not a bot-check error.
    await expect(booked).toBeVisible();
    // The manage link is on screen as a button, and the page never scrolls sideways.
    await expect(page.getByRole("link", { name: "Change or cancel" })).toHaveAttribute("href", /^\/m\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("after an error, pressing again gets a fresh bot check and books", async ({ page }) => {
  await toDetails(page, "Dre");
  await page.getByLabel("Your name").fill(`${TAG} retry`);
  await page.getByLabel("Mobile phone").fill("555-0000"); // not a real number: the engine says so
  const button = page.getByRole("group", { name: "Your booking" }).getByRole("button").first();
  await expect(button).toHaveText(/^Confirm for /, { timeout: 20_000 });
  await button.click();
  await expect(page.locator("main [role=alert]")).toBeVisible();
  // The used token is dropped: the button waits for the new widget's token before it can be pressed.
  await page.getByLabel("Mobile phone").fill("(718) 555-0179");
  await expect(button).toHaveText(/^Confirm for /, { timeout: 20_000 });
  await button.click();
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible({ timeout: 15_000 });
});

test("the Client's note is saved and shown on the manage link", async ({ page }) => {
  await toDetails(page, "Dre");
  await page.getByLabel("Your name").fill(`${TAG} note`);
  await page.getByLabel("Mobile phone").fill("(718) 555-0178");
  await page.getByLabel(/Note for your barber/).fill("  Fade on the sides,\nfirst time here  ");
  await page.getByRole("group", { name: "Your booking" }).getByRole("button", { name: /^Confirm for / }).click();
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: "Change or cancel" }).click();
  await expect(page).toHaveURL(/\/m\//);
  await expect(page.getByText("Your note")).toBeVisible();
  await expect(page.getByText("Fade on the sides, first time here", { exact: true })).toBeVisible();
});
