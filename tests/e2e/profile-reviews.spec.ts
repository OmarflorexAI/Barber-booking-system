import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Reviews on the Profile tab (Owner): empty state, then two reviews (one with no name), Hide
 * dims a row and tags it "Hidden", Show brings it back, and the change survives a reload.
 * Builds a throwaway Shop with one Owner and deletes both afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const shop = { id: "", slug: `e2e-reviews-${randomUUID().slice(0, 8)}`, barberId: "", serviceId: "" };
let ownerEmail = "";
let ownerId = "";

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Reviews', '+17185550196') returning id`;
  shop.id = s.id;
  ownerEmail = `e2e-reviews-owner-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email: ownerEmail, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  ownerId = data.user.id;
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${shop.id}, ${ownerId}, 'owner')`;
  const [svc] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min, sort_order) values (${shop.id}, 'Haircut', 'Corte', 30, 0, 0) returning id`;
  const [b] = await sql<{ id: string }[]>`
    insert into public.barbers (shop_id, user_id, display_name, sort_order) values (${shop.id}, ${ownerId}, 'Marco', 0) returning id`;
  shop.serviceId = svc.id;
  shop.barberId = b.id;
});

test.afterAll(async () => {
  if (shop.id) await sql`delete from public.shops where id = ${shop.id}`;
  if (ownerId) await admin.auth.admin.deleteUser(ownerId);
  await sql.end();
});

async function addReview(name: string, rating: number, body: string, startsAt: string) {
  const [c] = await sql<{ id: string }[]>`
    insert into public.clients (shop_id, name, phone_e164) values (${shop.id}, ${name}, ${`+1718555${String(Math.floor(1000 + Math.random() * 8999))}`}) returning id`;
  const [bk] = await sql<{ id: string }[]>`
    insert into public.bookings (shop_id, barber_id, service_id, client_id, kind, status, starts_at, ends_at, blocked_until, price_cents, payment_method)
    values (${shop.id}, ${shop.barberId}, ${shop.serviceId}, ${c.id}, 'booking', 'arrived', ${startsAt}::timestamptz,
            ${startsAt}::timestamptz + interval '30 minutes', ${startsAt}::timestamptz + interval '30 minutes', 3000, 'in_person') returning id`;
  await sql`insert into public.reviews (shop_id, booking_id, barber_id, client_id, rating, body) values (${shop.id}, ${bk.id}, ${shop.barberId}, ${c.id}, ${rating}, ${body})`;
}

test("the Owner sees reviews on Profile and hides and shows one", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: ownerEmail });
  if (error) throw error;
  await page.goto(`/auth/callback?token_hash=${data.properties.hashed_token}&type=magiclink&next=/app/profile`);
  await expect(page).toHaveURL(/\/app\/profile/);

  const section = page.getByTestId("reviews-section");
  await expect(section.getByTestId("reviews-empty")).toHaveText(/No reviews yet/);

  await addReview("Marcus Taylor", 5, "Best fade in the Bronx.", "2026-11-10T15:00:00Z");
  await addReview("", 3, "Fine, but a long wait.", "2026-11-12T15:00:00Z");
  await page.reload();

  const rows = section.getByTestId("review-row");
  await expect(rows).toHaveCount(2);
  await expect(section.getByText("Client", { exact: true })).toBeVisible();
  await expect(section.getByText("with Marco · Haircut").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  const first = rows.filter({ hasText: "Best fade" });
  const hide = first.getByRole("button", { name: /^Hide review from/ });
  expect((await hide.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await hide.click();
  await expect(first).toHaveAttribute("data-hidden", "true");
  await expect(first.getByText("Hidden", { exact: true })).toBeVisible();
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/profile-reviews.png" });

  await page.reload();
  await expect(rows.filter({ hasText: "Best fade" })).toHaveAttribute("data-hidden", "true");
  await rows.filter({ hasText: "Best fade" }).getByRole("button", { name: /^Show review from/ }).click();
  await expect(rows.filter({ hasText: "Best fade" })).toHaveAttribute("data-hidden", "false");
});
