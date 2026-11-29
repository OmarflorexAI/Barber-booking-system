import { createHash, randomBytes, randomUUID } from "node:crypto";
import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * A Client reviews a past visit from the manage link (/m/<token>) on a phone: stars by tap
 * and by arrow keys, optional text, the public-name note, the saved state, and the read-only
 * review on a later visit. A future Booking shows no review card. Throwaway Shop, deleted after.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const MIN = 60_000;
let shopId = "";
let barberId = "";
let serviceId = "";
let phoneSeq = 0;

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name) values (${`e2e-rv-${randomUUID().slice(0, 8)}`}, 'E2E Review Shop') returning id`;
  shopId = s.id;
  const [b] = await sql<{ id: string }[]>`insert into public.barbers (shop_id, display_name) values (${shopId}, 'Dre') returning id`;
  barberId = b.id;
  const [sv] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min) values (${shopId}, 'Haircut', 'Corte', 30, 0) returning id`;
  serviceId = sv.id;
  await sql`insert into public.barber_services (shop_id, barber_id, service_id, price_cents) values (${shopId}, ${barberId}, ${serviceId}, 3500)`;
});

test.afterAll(async () => {
  if (shopId) await sql`delete from public.shops where id = ${shopId}`;
  await sql.end();
});

/** A confirmed Booking starting `inMinutes` from now (negative = in the past); returns its manage token. */
async function booking(inMinutes: number) {
  const token = randomBytes(16).toString("base64url");
  const [c] = await sql<{ id: string }[]>`
    insert into public.clients (shop_id, name, phone_e164) values (${shopId}, 'Marcus Taylor', ${`+1212556${String(100 + phoneSeq++).padStart(4, "0")}`}) returning id`;
  const startsAt = new Date(Math.floor((Date.now() + inMinutes * MIN) / (5 * MIN)) * 5 * MIN);
  const endsAt = new Date(startsAt.getTime() + 30 * MIN);
  await sql`
    insert into public.bookings (shop_id, barber_id, service_id, client_id, status, starts_at, ends_at, blocked_until,
                                 price_cents, payment_method, payment_status, manage_token_hash)
    values (${shopId}, ${barberId}, ${serviceId}, ${c.id}, 'confirmed', ${startsAt}, ${endsAt}, ${endsAt},
            3500, 'in_person', 'unpaid', ${createHash("sha256").update(token).digest("hex")})`;
  return token;
}

test("a past visit can be reviewed once, then shows the review read-only", async ({ page }) => {
  const token = await booking(-3 * 60);
  await page.goto(`/m/${token}`);
  await expect(page.getByRole("heading", { name: "How was your visit?" })).toBeVisible();
  await expect(page.getByText("Yours will show as Marcus T., with your barber's name (Dre).")).toBeVisible();

  // No stars yet: a neutral notice, nothing sent.
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByRole("form").getByRole("alert")).toHaveText("Tap a star to rate your visit.");

  // Tap 3 stars, then the arrow key moves to 4.
  await page.getByRole("radio", { name: "3 stars" }).check({ force: true });
  await page.getByRole("radio", { name: "3 stars" }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "4 stars" })).toBeChecked();

  // The counter only shows near the 280-character limit.
  const box = page.getByLabel("Tell us more (optional)");
  await box.fill("x".repeat(250));
  await expect(page.getByText("30 characters left")).toBeVisible();
  await box.fill("Clean fade, on time.");
  await expect(page.getByText(/characters left/)).toHaveCount(0);

  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByRole("heading", { name: "Thanks — your review is saved" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Rated 4 out of 5" })).toBeVisible();
  await expect(page.getByText("Clean fade, on time.")).toBeVisible();

  // Coming back: read-only, with the note that it may be shown.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your review" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Rated 4 out of 5" })).toBeVisible();
  await expect(page.getByText("It may appear on the shop's page.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send review" })).toHaveCount(0);
});

test("an upcoming Booking shows no review card", async ({ page }) => {
  const token = await booking(3 * 24 * 60);
  await page.goto(`/m/${token}`);
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How was your visit?" })).toHaveCount(0);
});
