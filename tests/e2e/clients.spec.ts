import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * Owner → Clients tab on a phone: the list (newest visit first), search, one Client's page
 * (call / text, visits, spent, history), Block and Unblock, and the Blocked filter with the
 * old Blocklist's add-a-number form. Throwaway Shop; everything is deleted afterwards.
 * Review screenshots only on request: S4_SHOTS=1 npx playwright test tests/e2e/clients.spec.ts -g screenshots
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const shop = { id: "", slug: `e2e-clients-${randomUUID().slice(0, 8)}` };
let ownerEmail = "";
let ownerId = "";
const LUIS = "+17185550311";
const ANA = "+19175550322";

async function addBooking(barberId: string, serviceId: string, clientId: string, startsAt: string, price: number) {
  await sql`
    insert into public.bookings (shop_id, barber_id, service_id, client_id, kind, status, starts_at, ends_at, blocked_until, price_cents, payment_method)
    values (${shop.id}, ${barberId}, ${serviceId}, ${clientId}, 'booking', 'arrived', ${startsAt}::timestamptz,
            ${startsAt}::timestamptz + interval '30 minutes', ${startsAt}::timestamptz + interval '30 minutes', ${price}, 'in_person')`;
}

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Clients Shop', '+17185550198') returning id`;
  shop.id = s.id;
  ownerEmail = `e2e-clients-owner-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email: ownerEmail, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  ownerId = data.user.id;
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${shop.id}, ${ownerId}, 'owner')`;
  const [cut] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min, sort_order)
    values (${shop.id}, 'Haircut', 'Corte', 30, 0, 0) returning id`;
  const [marco] = await sql<{ id: string }[]>`
    insert into public.barbers (shop_id, display_name, sort_order) values (${shop.id}, 'Marco', 0) returning id`;
  const [luis] = await sql<{ id: string }[]>`
    insert into public.clients (shop_id, name, phone_e164) values (${shop.id}, 'Luis Peña', ${LUIS}) returning id`;
  const [ana] = await sql<{ id: string }[]>`
    insert into public.clients (shop_id, name, phone_e164) values (${shop.id}, 'Ana Gómez', ${ANA}) returning id`;
  await addBooking(marco.id, cut.id, luis.id, "2026-09-01T15:00:00Z", 3000);
  await addBooking(marco.id, cut.id, luis.id, "2026-10-05T15:00:00Z", 3500);
  await addBooking(marco.id, cut.id, ana.id, "2026-11-10T15:00:00Z", 4000);
});

test.afterAll(async () => {
  if (shop.id) await sql`delete from public.shops where id = ${shop.id}`;
  if (ownerId) await admin.auth.admin.deleteUser(ownerId);
  await sql.end();
});

async function signIn(page: Page) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: ownerEmail });
  if (error) throw error;
  await page.goto(`/auth/callback?token_hash=${data.properties.hashed_token}&type=magiclink&next=/app/day`);
  await expect(page).toHaveURL(/\/app\/day/);
}

async function noSideways(page: Page) {
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

const blockedOf = async (phone: string) =>
  (await sql<{ blocked: boolean }[]>`select blocked from public.clients where shop_id = ${shop.id} and phone_e164 = ${phone}`)[0]?.blocked;

test("the Owner lists, searches and opens a Client, then blocks and unblocks them", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/clients");
  await expect(page.getByRole("heading", { name: "Clients", level: 1 })).toBeVisible();

  // Newest visit first: Ana (Nov 10) before Luis (Oct 5).
  const rows = page.getByRole("main").getByRole("list").getByRole("link");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Ana Gómez");
  await expect(rows.nth(0)).toContainText("(917) 555-0322");
  await expect(rows.nth(0)).toContainText("Last visit Nov 10, 2026");
  await expect(rows.nth(1)).toContainText("Luis Peña");
  await noSideways(page);

  // Search is server-side and lands in the URL.
  await page.getByLabel("Search Clients").fill("luis");
  await expect(page).toHaveURL(/q=luis/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Luis Peña");
  await page.getByLabel("Search Clients").fill("555-0322");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Ana Gómez");
  await page.getByLabel("Search Clients").fill("nobody");
  await expect(page.getByTestId("clients-empty")).toContainText("No Clients match “nobody”.");

  // Client page.
  await page.getByLabel("Search Clients").fill("luis");
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await expect(page.getByRole("heading", { name: "Luis Peña", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Call (718) 555-0311" })).toHaveAttribute("href", `tel:${LUIS}`);
  await expect(page.getByRole("link", { name: "Text (718) 555-0311" })).toHaveAttribute("href", `sms:${LUIS}`);
  await expect(page.getByTestId("client-visits")).toHaveText("2");
  await expect(page.getByTestId("client-spent")).toHaveText("$65");
  await expect(page.getByTestId("client-last")).toContainText("Haircut with Marco");
  await expect(page.getByTestId("client-history").getByRole("listitem")).toHaveCount(2);
  await noSideways(page);

  // Block, asking once.
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByText("Block (718) 555-0311? They won't be able to book online.")).toBeVisible();
  await page.getByRole("button", { name: "Block number" }).click();
  await expect(page.getByTestId("client-blocked-note")).toBeVisible();
  expect(await blockedOf(LUIS)).toBe(true);

  // The Blocked filter lists them.
  await page.goto("/app/clients?filter=blocked");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Blocked");
  await rows.first().click();

  // Unblock.
  await page.getByRole("button", { name: "Unblock", exact: true }).click();
  await expect(page.getByText("Unblock (718) 555-0311? They'll be able to book online again.")).toBeVisible();
  await page.getByRole("button", { name: "Unblock", exact: true }).last().click();
  await expect(page.getByTestId("client-blocked-note")).toHaveCount(0);
  expect(await blockedOf(LUIS)).toBe(false);
});

test("the Blocked filter blocks a number that never booked, and it can be unblocked", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/clients?filter=blocked");
  await expect(page.getByTestId("clients-empty")).toContainText("No blocked numbers.");

  const input = page.getByLabel("Block a phone number");
  await expect(input).toHaveAttribute("inputmode", "tel");
  await input.fill("555-12");
  await page.getByRole("button", { name: "Block number" }).click();
  await expect(page.locator("#block-phone-error")).toContainText("doesn't look right");
  await expect(input).toHaveValue("555-12");

  await input.fill("347 555 9011");
  await page.getByRole("button", { name: "Block number" }).click();
  const rows = page.getByRole("main").getByRole("list").getByRole("link");
  await expect(rows.first()).toContainText("(347) 555-9011");
  await expect(input).toHaveValue("");
  expect(await blockedOf("+13475559011")).toBe(true);
  await noSideways(page);

  await rows.first().click();
  await page.getByRole("button", { name: "Unblock", exact: true }).click();
  await page.getByRole("button", { name: "Unblock", exact: true }).last().click();
  await expect(page.getByTestId("client-blocked-note")).toHaveCount(0);
  expect(await blockedOf("+13475559011")).toBe(false);
});

test("in Spanish the Clients tab and a Client page are translated", async ({ page, context }) => {
  await context.addCookies([{ name: "lang", value: "es", url: "http://localhost:3000" }]);
  await signIn(page);
  await page.goto("/app/clients");
  await expect(page.getByRole("heading", { name: "Clientes", level: 1 })).toBeVisible();
  await expect(page.getByText("2 clientes")).toBeVisible();
  await expect(page.getByText(/^Última visita .*2026$/).first()).toBeVisible();
  await page.getByRole("link", { name: /Luis Peña/ }).click();
  await expect(page.getByRole("link", { name: "Llamar al (718) 555-0311" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Enviar mensaje al (718) 555-0311" })).toBeVisible();
  await expect(page.getByText("Historial")).toBeVisible();
  await expect(page.getByTestId("client-last")).toContainText("Corte con Marco");
});

test("review screenshots (Clients list and a Client)", async ({ page, context }) => {
  test.skip(!process.env.S4_SHOTS, "screenshots only on request");
  test.setTimeout(120_000);
  await signIn(page);
  for (const theme of ["light", "dark"] as const) {
    await context.addCookies([{ name: "theme", value: theme, url: "http://localhost:3000" }]);
    for (const [w, h] of [[390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto("/app/clients");
      await expect(page.getByRole("heading", { name: "Clients", level: 1 })).toBeVisible();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `.impeccable/review/s4-clients-list-${w}-${theme}.png`, fullPage: w < 1000 });
      await page.getByRole("main").getByRole("list").getByRole("link").nth(1).click();
      await expect(page.getByTestId("client-visits")).toBeVisible();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `.impeccable/review/s4-clients-detail-${w}-${theme}.png`, fullPage: w < 1000 });
    }
  }
});
