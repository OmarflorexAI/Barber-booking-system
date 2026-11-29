import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * First sign-in: a new Owner lands on /app/welcome once (needs migration
 * 20261128110000_owner_welcome_seen applied); the second sign-in goes to Today. Also the
 * manifest scope. Throwaway Shop and user, deleted afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const shop = { id: "", slug: `e2e-wel-${randomUUID().slice(0, 8)}` };
let userId = "";
let email = "";

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Welcome Shop', '+17185550197') returning id`;
  shop.id = s.id;
  email = `e2e-welcome-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  userId = data.user.id;
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${shop.id}, ${userId}, 'owner')`;
});

test.afterAll(async () => {
  if (shop.id) await sql`delete from public.shops where id = ${shop.id}`;
  if (userId) await admin.auth.admin.deleteUser(userId);
  await sql.end();
});

async function link() {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  return `/auth/callback?token_hash=${data.properties.hashed_token}&type=magiclink`;
}

test("the manifest is scoped to /app and starts on Today", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  const m = await res.json();
  expect(m.start_url).toBe("/app/day");
  expect(m.scope).toBe("/app");
  expect(m.display).toBe("standalone");
});

test("a new Owner lands on the welcome checklist once", async ({ page }) => {
  await page.goto(await link());
  await expect(page).toHaveURL(/\/app\/welcome/);
  await expect(page.getByRole("heading", { name: "Welcome to Barber Master" })).toBeVisible();
  await expect(page.getByTestId("welcome-url")).toHaveText(new RegExp(`/b/${shop.slug}$`));
  await expect(page.getByRole("link", { name: "Open QR card" })).toHaveAttribute("href", "/app/settings/link");
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.context().clearCookies();
  await page.goto(await link());
  await expect(page).toHaveURL(/\/app\/day/);
});
