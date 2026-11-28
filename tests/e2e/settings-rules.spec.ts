import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Owner Profile → Booking rules on a phone: saving a cutoff over 2 hours shows the reminder
 * warning. (The Blocklist moved to the Clients tab: see clients.spec.ts.) Builds a
 * throwaway Shop (random slug) with the Owner's magic-link sign-in and deletes it afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const shop = { id: "", slug: `e2e-rules-${randomUUID().slice(0, 8)}` };
const emails = { owner: "" };
const userIds: string[] = [];

async function staffUser(label: string) {
  const email = `e2e-rules-${label}-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  userIds.push(data.user.id);
  return { id: data.user.id, email };
}

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Rules Shop', '+17185550197') returning id`;
  shop.id = s.id;
  const owner = await staffUser("owner");
  emails.owner = owner.email;
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${shop.id}, ${owner.id}, 'owner')`;
});

test.afterAll(async () => {
  if (shop.id) await sql`delete from public.shops where id = ${shop.id}`;
  for (const id of userIds) await admin.auth.admin.deleteUser(id);
  await sql.end();
});

async function signIn(page: Page, email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  await page.goto(`/auth/callback?token_hash=${data.properties.hashed_token}&type=magiclink&next=/app/day`);
  await expect(page).toHaveURL(/\/app\/day/);
}

async function noSideways(page: Page) {
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test("the Owner saves a cutoff over 2 hours and sees the reminder warning", async ({ page }) => {
  await signIn(page, emails.owner);
  await page.goto("/app/profile");
  await page.getByRole("link", { name: /Booking rules/ }).click();
  await expect(page.getByRole("heading", { name: "Booking rules" })).toBeVisible();

  await page.getByText("3 h before", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("The reminder will arrive after the cutoff.")).toBeVisible();
  await expect(page.getByTestId("cutoff-current")).toHaveText("Now: 3 h before");
  const [row] = await sql<{ m: number }[]>`select cancel_cutoff_minutes m from public.shops where id = ${shop.id}`;
  expect(row.m).toBe(180);

  // Back to 2 h: saved, no warning.
  await page.getByText("2 h before", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("The reminder will arrive after the cutoff.")).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("cutoff-current")).toHaveText("Now: 2 h before");
  await noSideways(page);
});
