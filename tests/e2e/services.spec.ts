import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * The Services tab (/app/services) on a phone: Haircuts | Offers, add a haircut with one Shop
 * price (every Barber switched on gets it), edit the price for all Barbers at once, switch a
 * Barber off, "from $X" while Barbers' own prices differ, reorder, hide and show again, and the
 * Spanish empty state. Builds a throwaway Shop (random slug) with one Owner sign-in and two
 * Barbers, and deletes it afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const shop = { id: "", slug: `e2e-svc-${randomUUID().slice(0, 8)}`, dre: "", kim: "", cut: "" };
let ownerEmail = "";
const userIds: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name, phone) values (${shop.slug}, 'E2E Services Shop', '+17185550197') returning id`;
  shop.id = s.id;
  ownerEmail = `e2e-svc-owner-${randomUUID().slice(0, 8)}@example.com`;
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
  // One haircut already there, so reorder has something to move past.
  const [cut] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min, sort_order)
    values (${shop.id}, 'Haircut', 'Corte', 30, 0, 0) returning id`;
  shop.cut = cut.id;
  await sql`insert into public.barber_services (shop_id, barber_id, service_id, price_cents) values (${shop.id}, ${shop.dre}, ${cut.id}, 3000)`;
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

async function prices(serviceId: string) {
  const rows = await sql<{ barber_id: string; price_cents: number }[]>`
    select barber_id, price_cents from public.barber_services where service_id = ${serviceId}`;
  return Object.fromEntries(rows.map((r) => [r.barber_id, r.price_cents]));
}

const rowNames = (page: Page) => page.getByRole("list", { name: "Haircuts", exact: true }).getByRole("button", { name: /^Edit / });

test("the Owner adds a haircut, sets one price for every Barber, switches a Barber off, reorders, hides and shows it", async ({ page }) => {
  await signIn(page, ownerEmail);
  // The old URL forwards to the tab.
  await page.goto("/app/settings/services");
  await expect(page).toHaveURL(/\/app\/services$/);
  await expect(page.getByRole("heading", { name: "Services", level: 1 })).toBeVisible();

  // Haircuts | Offers.
  const haircutsTab = page.getByRole("button", { name: "Haircuts" });
  await expect(haircutsTab).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Offers" }).click();
  await expect(page.getByRole("heading", { name: "No Offers yet" })).toBeVisible();
  await haircutsTab.click();
  await expect(rowNames(page)).toHaveText([/Haircut/]);
  await expect(page.getByRole("button", { name: "Edit Haircut" })).toContainText("$30");

  // Add "Fade", 45 min, $35: both Barbers start switched on.
  await page.getByRole("button", { name: "Add haircut" }).click();
  const sheet = page.getByRole("dialog", { name: "New haircut" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Save haircut" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Type the haircut's name in English.");
  await sheet.getByLabel("Name in English").fill("Fade");
  await sheet.getByLabel("Name in Spanish (optional)").fill("Degradado");
  await sheet.getByLabel("Description in English (optional)").fill("Skin fade, finished with a razor.");
  await choose(sheet, "How long it takes", "45 min");
  await sheet.getByRole("button", { name: "Save haircut" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Type a price");
  await sheet.getByLabel("Price").fill("35");
  await expect(sheet.getByRole("switch", { name: "Dre Santos" })).toHaveAttribute("aria-checked", "true");
  await expect(sheet.getByRole("switch", { name: "Kim Lee" })).toHaveAttribute("aria-checked", "true");
  await sheet.getByRole("button", { name: "Save haircut" }).click();
  await expect(sheet).toBeHidden();
  const fadeRow = page.getByRole("button", { name: "Edit Fade" });
  await expect(fadeRow).toContainText("45 min");
  await expect(fadeRow).toContainText("2 Barbers");
  await expect(fadeRow).toContainText("$35");
  const [fade] = await sql<{ id: string; name_es: string; duration_min: number; description_en: string }[]>`
    select id, name_es, duration_min, description_en from public.services where shop_id = ${shop.id} and name_en = 'Fade'`;
  expect(fade).toMatchObject({ name_es: "Degradado", duration_min: 45, description_en: "Skin fade, finished with a razor." });
  expect(await prices(fade.id)).toEqual({ [shop.dre]: 3500, [shop.kim]: 3500 });
  await noSideways(page);

  // Clients see it with its price.
  const client = await page.context().newPage();
  await client.goto(`/b/${shop.slug}`);
  await expect(client.getByRole("link", { name: /^Fade\b/ })).toContainText("$35");

  // Edit the Shop price: every Barber's row changes at once. Switch Kim off.
  await fadeRow.click();
  const edit = page.getByRole("dialog", { name: "Edit haircut" });
  await expect(edit.getByLabel("Name in English")).toHaveValue("Fade");
  await expect(edit.getByLabel("Price")).toHaveValue("35");
  await edit.getByLabel("Price").fill("40");
  await edit.getByRole("switch", { name: "Kim Lee" }).click();
  await expect(edit.getByRole("switch", { name: "Kim Lee" })).toHaveAttribute("aria-checked", "false");
  await edit.getByRole("button", { name: "Save haircut" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Fade saved.");
  await expect(fadeRow).toContainText("$40");
  await expect(fadeRow).toContainText("1 Barber");
  expect(await prices(fade.id)).toEqual({ [shop.dre]: 4000 });
  await client.reload();
  await expect(client.getByRole("link", { name: /^Fade\b/ })).toContainText("$40");

  // Kim back on, picking up the Shop price; then a per-Barber price makes it "from".
  await fadeRow.click();
  await edit.getByRole("switch", { name: "Kim Lee" }).click();
  await edit.getByRole("button", { name: "Save haircut" }).click();
  await expect(edit).toBeHidden();
  expect(await prices(fade.id)).toEqual({ [shop.dre]: 4000, [shop.kim]: 4000 });
  await sql`update public.barber_services set price_cents = 3500 where service_id = ${fade.id} and barber_id = ${shop.kim}`;
  await page.reload();
  await expect(fadeRow).toContainText("from $35");
  // Saving with the price left empty keeps each Barber's own price.
  await fadeRow.click();
  await expect(edit.getByLabel("Price")).toHaveValue("");
  await expect(edit.getByText("Barbers charge $35 to $40 now.")).toBeVisible();
  await choose(edit, "How long it takes", "30 min");
  await edit.getByRole("button", { name: "Save haircut" }).click();
  await expect(edit).toBeHidden();
  await expect(fadeRow).toContainText("30 min");
  expect(await prices(fade.id)).toEqual({ [shop.dre]: 4000, [shop.kim]: 3500 });

  // Reorder: Fade moves above Haircut, and stays there after a reload.
  await expect(rowNames(page)).toHaveText([/Haircut/, /Fade/]);
  await expect(page.getByRole("button", { name: "Move Haircut up" })).toBeDisabled();
  await page.getByRole("button", { name: "Move Fade up" }).click();
  await expect(page.getByRole("status")).toContainText("Fade is now 1 of 2.");
  await expect(async () => {
    const rows = await sql<{ name_en: string }[]>`select name_en from public.services where shop_id = ${shop.id} order by sort_order`;
    expect(rows.map((r) => r.name_en)).toEqual(["Fade", "Haircut"]);
  }).toPass();
  await page.reload();
  await expect(rowNames(page)).toHaveText([/Fade/, /Haircut/]);

  // Hide Fade: it moves to "Hidden from Clients" and leaves the booking page.
  await fadeRow.click();
  await edit.getByRole("switch", { name: "Clients can book it" }).click();
  await edit.getByRole("button", { name: "Save haircut" }).click();
  await expect(edit).toBeHidden();
  await expect(rowNames(page)).toHaveText([/Haircut/]);
  const hidden = page.getByRole("list", { name: "Hidden haircuts" });
  await expect(hidden.getByRole("button", { name: "Edit Fade" })).toBeVisible();
  await client.reload();
  await expect(client.getByRole("link", { name: /^Haircut\b/ })).toBeVisible();
  await expect(client.getByRole("link", { name: /^Fade\b/ })).toHaveCount(0);

  // Show it again: back at the end of the list.
  await hidden.getByRole("button", { name: "Edit Fade" }).click();
  await edit.getByRole("switch", { name: "Clients can book it" }).click();
  await edit.getByRole("button", { name: "Save haircut" }).click();
  await expect(edit).toBeHidden();
  await expect(rowNames(page)).toHaveText([/Haircut/, /Fade/]);
  await expect(page.getByRole("list", { name: "Hidden haircuts" })).toHaveCount(0);
  await noSideways(page);
});

test("in Spanish the tab uses Spanish names and the empty state offers Add", async ({ page, context }) => {
  await sql`update public.services set active = false where shop_id = ${shop.id}`;
  await context.addCookies([{ name: "lang", value: "es", url: "http://localhost:3000" }]);
  await signIn(page, ownerEmail);
  await page.goto("/app/services");
  await expect(page.getByRole("heading", { name: "Servicios", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cortes" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Todavía no hay cortes.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Agregar corte" }).click();
  const sheet = page.getByRole("dialog", { name: "Nuevo corte" });
  await sheet.getByLabel("Nombre en inglés", { exact: true }).fill("Beard trim");
  await sheet.getByLabel("Nombre en español (opcional)").fill("Arreglo de barba");
  await sheet.getByLabel("Precio").fill("15");
  await choose(sheet, "Cuánto dura", "15 min");
  await choose(sheet, "Tiempo para limpiar después", "5 min");
  await sheet.getByRole("button", { name: "Guardar corte" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Editar Arreglo de barba" })).toContainText("$15");
  await expect(page.getByRole("button", { name: "Editar Arreglo de barba" })).toContainText("2 barberos");
  await page.getByRole("button", { name: "Ofertas" }).click();
  await expect(page.getByRole("heading", { name: "Todavía no hay ofertas" })).toBeVisible();
  await noSideways(page);
});

/** Opens the staff app's Select by its label and picks the option by its text. */
async function choose(scope: Locator, label: string, option: string) {
  await scope.getByRole("combobox", { name: label }).click();
  await scope.getByRole("listbox", { name: label }).getByRole("option", { name: option, exact: true }).click();
  await expect(scope.getByRole("combobox", { name: label })).toHaveText(option);
}
