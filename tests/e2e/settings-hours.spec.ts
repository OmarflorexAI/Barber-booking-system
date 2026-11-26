import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Owner Settings → Hours & closed days on a phone: add then remove a closed day, edit a Barber's
 * hours from the page, and a closed day over a live Booking shows the neutral notice. Builds a
 * throwaway Shop (random slug) with the Owner's magic-link sign-in and deletes it afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const shop = { id: "", slug: `e2e-hours-${randomUUID().slice(0, 8)}`, dre: "" };
const emails = { owner: "" };
const userIds: string[] = [];

/** A New York calendar day `n` days from today, as YYYY-MM-DD. */
async function dayFromNow(n: number) {
  const [r] = await sql<{ d: string }[]>`select (((now() at time zone 'America/New_York')::date) + ${n}::int)::text as d`;
  return r.d;
}

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Hours Shop', '+17185550196') returning id`;
  shop.id = s.id;
  const email = `e2e-hours-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  userIds.push(data.user.id);
  emails.owner = email;
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${shop.id}, ${data.user.id}, 'owner')`;
  const [b] = await sql<{ id: string }[]>`insert into public.barbers (shop_id, display_name) values (${shop.id}, 'Dre') returning id`;
  shop.dre = b.id;
  for (const wd of [1, 2, 3, 4, 5]) {
    await sql`insert into public.weekly_hours (shop_id, barber_id, weekday, start_time, end_time) values (${shop.id}, ${shop.dre}, ${wd}, '09:00', '19:00')`;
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

/** Fill the date and press Add; retried because the form may not be hydrated yet right after load. */
async function addClosed(page: Page, day: string, done: () => Promise<unknown>) {
  await expect(async () => {
    await page.getByLabel("Closed day", { exact: true }).fill(day);
    await page.getByRole("button", { name: "Add closed day" }).click();
    await done();
  }).toPass({ timeout: 30_000 });
}

async function noSideways(page: Page) {
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test("the Settings row opens the page and shows each Barber's week", async ({ page }) => {
  await signIn(page, emails.owner);
  await page.goto("/app/settings");
  await page.getByRole("link", { name: /Hours & closed days/ }).click();
  await expect(page.getByRole("heading", { name: "Hours & closed days", level: 1 })).toBeVisible();
  await expect(page.getByTestId("week-summary")).toHaveText("Mon–Fri 9:00 AM–7:00 PM · Sat–Sun closed");
  await noSideways(page);
});

test("the Owner adds a closed day and then removes it", async ({ page }) => {
  await signIn(page, emails.owner);
  await page.goto("/app/settings/hours");
  const day = await dayFromNow(30);
  await addClosed(page, day, () => expect(page.getByRole("status").filter({ hasText: "Clients can't book that day." })).toBeVisible({ timeout: 4000 }));
  await expect(page.getByTestId("closed-day")).toHaveCount(1);
  const [row] = await sql<{ n: number }[]>`select count(*)::int n from public.shop_closed_days where shop_id = ${shop.id} and day = ${day}::date`;
  expect(row.n).toBe(1);

  await page.getByRole("button", { name: /^Reopen / }).click();
  await expect(page.getByTestId("closed-day")).toHaveCount(0);
  const [gone] = await sql<{ n: number }[]>`select count(*)::int n from public.shop_closed_days where shop_id = ${shop.id}`;
  expect(gone.n).toBe(0);
});

test("the Owner edits a Barber's hours from this page", async ({ page }) => {
  await signIn(page, emails.owner);
  await page.goto("/app/settings/hours");
  await page.getByRole("link", { name: /Edit Dre's hours/ }).click();
  await expect(page.getByRole("heading", { name: "Hours & days off" })).toBeVisible();
  const week = page.getByRole("form", { name: "Weekly hours" });
  const monday = week.getByRole("listitem").filter({ has: page.getByRole("switch", { name: "Works on Monday" }) });
  await monday.getByRole("combobox", { name: "To", exact: true }).click();
  await monday.getByRole("listbox", { name: "To", exact: true }).getByRole("option", { name: /^8:00\sPM$/ }).click();
  await week.getByRole("button", { name: "Save hours" }).click();
  await expect(week.getByRole("status")).toHaveText("Hours saved.");

  await page.goto("/app/settings/hours");
  await expect(page.getByTestId("week-summary")).toHaveText("Mon 9:00 AM–8:00 PM · Tue–Fri 9:00 AM–7:00 PM · Sat–Sun closed");
});

test("a closed day over a live Booking shows the notice and changes nothing", async ({ page }) => {
  const day = await dayFromNow(6);
  const [c] = await sql<{ id: string }[]>`
    insert into public.clients (shop_id, name, phone_e164) values (${shop.id}, 'E2E Hours', '+12125550198') returning id`;
  const [sv] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min) values (${shop.id}, 'Haircut', 'Corte', 30, 0) returning id`;
  await sql`
    insert into public.bookings (shop_id, barber_id, service_id, client_id, status, starts_at, ends_at, blocked_until, price_cents, payment_method, payment_status)
    select ${shop.id}, ${shop.dre}, ${sv.id}, ${c.id}, 'confirmed', t, t + interval '30 minutes', t + interval '30 minutes', 3500, 'in_person', 'unpaid'
    from (select (${day}::date + time '12:00') at time zone 'America/New_York' as t) x`;

  await signIn(page, emails.owner);
  await page.goto("/app/settings/hours");
  await addClosed(page, day, () => expect(page.locator("#closed-error")).toContainText("There are bookings that day. Move or delete them first.", { timeout: 4000 }));
  await expect(page.getByRole("link", { name: "Open that day" })).toBeVisible();
  const [row] = await sql<{ n: number }[]>`select count(*)::int n from public.shop_closed_days where shop_id = ${shop.id}`;
  expect(row.n).toBe(0);
});

test("Spanish shows the same page in Spanish", async ({ page, context }) => {
  await context.addCookies([{ name: "lang", value: "es", url: "http://localhost:3000" }]);
  await signIn(page, emails.owner);
  await page.goto("/app/settings/hours");
  await expect(page.getByRole("heading", { name: "Horario y días cerrados", level: 1 })).toBeVisible();
  await expect(page.getByTestId("week-summary").first()).toContainText("sáb–dom cerrado");
});
