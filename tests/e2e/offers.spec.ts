import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Offers (Services -> Offers) on a phone: New offer on a haircut, the live list with the regular
 * price struck through, the Client site showing the special with "until <date>", End offer with
 * its confirmation, and no sideways scroll at 360px. Throwaway Shop, deleted afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const shop = { id: "", slug: `e2e-off-${randomUUID().slice(0, 8)}`, dre: "", kim: "", cut: "" };
let ownerEmail = "";
const userIds: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Offers Shop', '+17185550198') returning id`;
  shop.id = s.id;
  ownerEmail = `e2e-off-owner-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email: ownerEmail, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  userIds.push(data.user.id);
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${shop.id}, ${data.user.id}, 'owner')`;
  for (const [key, name, sort] of [["dre", "Dre Santos", 0], ["kim", "Kim Lee", 1]] as const) {
    const [b] = await sql<{ id: string }[]>`
      insert into public.barbers (shop_id, display_name, sort_order) values (${shop.id}, ${name}, ${sort}) returning id`;
    shop[key] = b.id;
    for (let wd = 0; wd < 7; wd++) {
      await sql`
        insert into public.weekly_hours (shop_id, barber_id, weekday, start_time, end_time)
        values (${shop.id}, ${b.id}, ${wd}, '09:00', '19:00')`;
    }
  }
  const [cut] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min, sort_order)
    values (${shop.id}, 'Haircut', 'Corte', 30, 0, 0) returning id`;
  shop.cut = cut.id;
  for (const b of [shop.dre, shop.kim]) {
    await sql`insert into public.barber_services (shop_id, barber_id, service_id, price_cents) values (${shop.id}, ${b}, ${cut.id}, 3000)`;
  }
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

test("an Owner sets an Offer, Clients see it, then the Owner ends it", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, ownerEmail);
  await page.goto("/app/services");
  await page.getByRole("button", { name: "Offers" }).click();
  await expect(page.getByText("No Offers yet")).toBeVisible();

  await page.getByRole("button", { name: "New offer" }).click();
  const sheet = page.getByRole("dialog", { name: "New Offer" });
  await sheet.getByLabel("Offer price").fill("30");
  await sheet.locator('input[type="date"]').fill(new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10));
  await sheet.getByRole("button", { name: "Save offer" }).click();
  await expect(sheet.getByRole("alert")).toContainText("lower than");

  await sheet.getByLabel("Offer price").fill("25");
  await sheet.getByRole("button", { name: "Save offer" }).click();
  await expect(sheet).not.toBeVisible();
  const list = page.getByRole("list", { name: "Active Offers" });
  await expect(list).toContainText("Haircut");
  await expect(list).toContainText("$25");
  await expect(list).toContainText("All Barbers");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // The Client site: the special price, the regular one struck through, and the last day.
  await page.goto(`/b/${shop.slug}`);
  const tile = page.locator("a", { hasText: "Haircut" }).filter({ hasText: "$25" }).first();
  await expect(tile).toContainText("$30");
  await expect(tile).toContainText("until");

  await page.goto("/app/services");
  await page.getByRole("button", { name: "Offers" }).click();
  await page.getByRole("button", { name: "Edit the Offer on Haircut" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Offer" });
  await edit.getByRole("button", { name: "End offer" }).click();
  await expect(edit).toContainText("regular price from now on");
  await edit.getByRole("button", { name: "Yes, end it" }).click();
  await expect(edit).not.toBeVisible();
  await expect(page.getByText("No Offers yet")).toBeVisible();
  const rows = await sql`select 1 from public.barber_services where service_id = ${shop.cut} and special_price_cents is not null`;
  expect(rows.length).toBe(0);
});
