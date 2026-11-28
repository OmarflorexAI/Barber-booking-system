import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

/**
 * The Owner's Bookings tab (/app/bookings) on a phone: pick another day on the calendar and see
 * its Bookings, book a Client who called into a real free time, and log a Walk-in with the
 * Client's name and phone. Builds a throwaway Shop and Owner, and deletes all of it afterwards.
 */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, onnotice: () => {} });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const MIN = 60_000;
const TZ = "America/New_York";

const ids = { shop: "", carlos: "", dre: "", cut: "" };
const owner = { id: "", email: "" };
const localDate = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
/** A local New York date and hour as a UTC instant (either offset; the right one round-trips). */
function nyAt(date: string, hour: number): Date {
  for (const off of ["-05:00", "-04:00"]) {
    const d = new Date(`${date}T${String(hour).padStart(2, "0")}:00:00${off}`);
    if (localDate(d) === date && Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(d)) === hour) return d;
  }
  throw new Error("bad local time");
}
const today = localDate(new Date());
const later = localDate(new Date(Date.now() + 3 * 24 * 60 * MIN));
const phone = () => `+1347${String(2_000_000 + Math.floor(Math.random() * 7_000_000))}`;

test.beforeAll(async () => {
  const [s] = await sql<{ id: string }[]>`
    insert into public.shops (slug, name, sms_enabled, plan) values (${`e2e-bk-${randomUUID().slice(0, 8)}`}, 'E2E Bookings Shop', false, 'pro') returning id`;
  ids.shop = s.id;
  const barber = async (name: string, sort: number) => {
    const [b] = await sql<{ id: string }[]>`insert into public.barbers (shop_id, display_name, sort_order) values (${ids.shop}, ${name}, ${sort}) returning id`;
    for (let wd = 0; wd < 7; wd++) {
      await sql`insert into public.weekly_hours (shop_id, barber_id, weekday, start_time, end_time) values (${ids.shop}, ${b.id}, ${wd}, '08:00', '22:00')`;
    }
    return b.id;
  };
  ids.carlos = await barber("Carlos", 0);
  ids.dre = await barber("Dre", 1);
  const [sv] = await sql<{ id: string }[]>`
    insert into public.services (shop_id, name_en, name_es, duration_min, buffer_min) values (${ids.shop}, 'Haircut', 'Corte', 30, 0) returning id`;
  ids.cut = sv.id;
  for (const b of [ids.carlos, ids.dre]) {
    await sql`insert into public.barber_services (shop_id, barber_id, service_id, price_cents) values (${ids.shop}, ${b}, ${ids.cut}, 3500)`;
  }

  const email = `e2e-bookings-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("no user");
  Object.assign(owner, { id: data.user.id, email });
  await sql`insert into public.shop_members (shop_id, user_id, role) values (${ids.shop}, ${owner.id}, 'owner')`;

  // One Booking three days out, so the calendar has a dot and that day has a row.
  const [c] = await sql<{ id: string }[]>`insert into public.clients (shop_id, name, phone_e164) values (${ids.shop}, 'Rosa Seeded', ${phone()}) returning id`;
  const starts = nyAt(later, 11);
  const ends = new Date(starts.getTime() + 30 * MIN);
  await sql`
    insert into public.bookings (shop_id, barber_id, service_id, client_id, kind, status, starts_at, ends_at, blocked_until, price_cents, payment_method)
    values (${ids.shop}, ${ids.dre}, ${ids.cut}, ${c.id}, 'booking', 'confirmed', ${starts}, ${ends}, ${ends}, 3500, 'in_person')`;
});

test.afterAll(async () => {
  if (ids.shop) await sql`delete from public.shops where id = ${ids.shop}`;
  if (owner.id) await admin.auth.admin.deleteUser(owner.id);
  await sql.end();
});

async function signIn(page: Page, next = "/app/bookings") {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: owner.email });
  if (error) throw error;
  await page.goto(`/auth/callback?token_hash=${data.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
  await expect(page).toHaveURL(/\/app\/bookings/);
}

const list = (page: Page) => page.locator("ol").getByRole("button");

test("pick another day on the calendar and see its Bookings", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Bookings", level: 1 })).toBeVisible();
  const calendar = page.getByRole("region", { name: "Pick a day" });
  await expect(calendar.locator(`a[data-date="${today}"]`)).toHaveAttribute("aria-current", "date");
  if (later.slice(0, 7) !== today.slice(0, 7)) await calendar.getByRole("link", { name: "Next month" }).click();
  const day = calendar.locator(`a[data-date="${later}"]`);
  await expect(day).toHaveAccessibleName(/1 booking/);
  await day.click();
  await expect(page).toHaveURL(new RegExp(`date=${later}`));
  await expect(day).toHaveAttribute("aria-current", "date");
  await expect(list(page).filter({ hasText: "Rosa Seeded" })).toBeVisible();
  await expect(page.getByTestId("day-count")).toHaveText("1 booking");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("book a Client who called into a free time on that day", async ({ page }) => {
  await signIn(page, `/app/bookings?date=${later}`);
  await page.getByRole("button", { name: "New booking", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "New booking" })).toBeVisible();
  await expect(sheet.getByText("Texts are off for this shop, so tell the client the time yourself.")).toBeVisible();
  // The time picker opens on the day being looked at.
  await expect(sheet.getByRole("tab", { selected: true })).toHaveAccessibleName(new RegExp(`(^|\\D)${Number(later.slice(8))}(\\D|$)`));
  await sheet.getByRole("button", { name: /^\d{1,2}:\d{2}/ }).first().click();
  await sheet.getByRole("textbox", { name: "Name" }).fill("Pat Caller");
  await sheet.getByRole("textbox", { name: "Phone" }).fill("(347) 555-0187");
  await sheet.getByLabel("Note (optional)").fill("Low fade");
  await sheet.getByRole("button", { name: /^Book for / }).click();
  await expect(page.getByText(/^Booked for /)).toBeVisible();
  await expect(list(page).filter({ hasText: "Pat Caller" })).toBeVisible();
  await expect(page.getByTestId("day-count")).toHaveText("2 bookings");
  const [b] = await sql<{ status: string; kind: string; client_note: string }[]>`
    select b.status, b.kind, b.client_note from public.bookings b join public.clients c on c.id = b.client_id
    where b.shop_id = ${ids.shop} and c.name = 'Pat Caller'`;
  expect(b).toEqual({ status: "confirmed", kind: "booking", client_note: "Low fade" });
});

test("log a Walk-in with the Client's name and phone", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "New booking", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByText("Walk-in", { exact: true }).click();
  await expect(sheet.getByText(/^Starts now, at /)).toBeVisible();
  await sheet.getByText("Carlos", { exact: true }).click();
  await sheet.getByRole("textbox", { name: "Name" }).fill("Wally Walkin");
  // Only half the Client: the button explains instead of sending.
  await sheet.getByRole("button", { name: "Add walk-in" }).click();
  await expect(sheet.getByText("Add both the name and the phone, or leave both empty.")).toBeVisible();
  await sheet.getByRole("textbox", { name: "Phone" }).fill("(347) 555-0166");
  await sheet.getByRole("button", { name: "Add walk-in" }).click();
  await expect(page.getByText("Walk-in added.")).toBeVisible();
  await expect(list(page).filter({ hasText: "Walk-in" })).toBeVisible();
  const [w] = await sql<{ kind: string; status: string; name: string; barber_id: string }[]>`
    select b.kind, b.status, c.name, b.barber_id from public.bookings b join public.clients c on c.id = b.client_id
    where b.shop_id = ${ids.shop} and b.kind = 'walk_in'`;
  expect(w).toEqual({ kind: "walk_in", status: "arrived", name: "Wally Walkin", barber_id: ids.carlos });
});
