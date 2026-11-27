import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { chooseBarber, chooseHaircut, confirmButton, fillDetails, pickFirstTime } from "./booking-helpers";

config({ path: ".env.local", quiet: true });

/**
 * The one-screen booking (simplified flow R13 to R16, R25) on the demo Shop: the note is saved
 * on the Booking, the Done screen offers "Add to calendar" (an .ics made on the phone), and a
 * returning Client finds name and phone filled in, with "Not you?" to clear them.
 * Removes its own Bookings and Clients afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
const TAG = `E2E OneScreen ${Date.now()}`;
const PHONE = `(646) 555-0${100 + Math.floor(Math.random() * 900)}`;
const NOTE = "Low fade, line-up";

test.afterAll(async () => {
  await sql`
    delete from public.outbox where booking_id in (
      select b.id from public.bookings b join public.clients c on c.id = b.client_id where c.name like ${`${TAG}%`})`;
  await sql`delete from public.clients where name like ${`${TAG}%`}`;
  await sql.end();
});

test("book with a note, add to calendar, and come back pre-filled", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/b/demo-shop/book");
  await chooseHaircut(page, /^Haircut\b/);
  await chooseBarber(page, /Dre/);
  const time = await pickFirstTime(page);

  // The summary follows the choices, and the button says what happens.
  const summary = page.getByRole("region", { name: "Your booking" });
  await expect(summary).toContainText("Dre");
  await expect(summary).toContainText(time);
  await expect(page.getByLabel("Note for your barber (optional)")).toHaveAttribute("maxlength", "200");
  await page.getByRole("button", { name: /^Add a note/ }).click();
  await page.getByLabel("Note for your barber (optional)").fill(NOTE);
  await fillDetails(page, `${TAG} Ana`, PHONE);
  await expect(page.getByRole("button", { name: "Not you?" })).toHaveCount(0);
  await expect(confirmButton(page)).toBeEnabled({ timeout: 20_000 });
  await confirmButton(page).click();

  // Done: the check, the summary, the manage link, and an .ics to add to the calendar.
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible({ timeout: 15_000 });
  const ics = page.getByRole("link", { name: "Add to calendar" });
  await expect(ics).toHaveAttribute("download", /\.ics$/);
  const href = decodeURIComponent((await ics.getAttribute("href"))!);
  expect(href).toMatch(/^data:text\/calendar/);
  expect(href).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  expect(href).toContain("Fresh Cuts Barbershop");
  await expect(page.getByRole("link", { name: /Google Calendar/ })).toHaveAttribute("href", /calendar\.google\.com/);
  await expect(page.getByRole("link", { name: "Change or cancel" })).toHaveAttribute("href", /^\/m\//);

  // The note is on the Booking (the Barber sees it on /app/day).
  const [row] = await sql<{ client_note: string }[]>`
    select b.client_note from public.bookings b join public.clients c on c.id = b.client_id where c.name = ${`${TAG} Ana`}`;
  expect(row?.client_note).toBe(NOTE);

  // A returning Client: name and phone are filled in from this phone.
  await page.goto("/b/demo-shop/book");
  await expect(page.getByLabel("Your name")).toHaveValue(`${TAG} Ana`);
  await expect(page.getByLabel("Mobile phone")).toHaveValue(PHONE);
  await expect(page.getByLabel("Note for your barber (optional)")).toHaveValue("");
  await page.getByRole("button", { name: "Not you?" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("");
  await expect(page.getByLabel("Mobile phone")).toHaveValue("");
  await page.reload();
  await expect(page.getByLabel("Your name")).toHaveValue("");
});
