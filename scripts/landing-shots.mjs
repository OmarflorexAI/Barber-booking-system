// Real screenshots of the demo Shop's Client pages for the landing page (public/landing/shots/).
// Pixel 7 size (412 x 915), dark theme, so they sit on the near-black landing:
//   client-home   /b/demo-shop             (the hero)
//   client-book   /b/demo-shop/book        (a haircut, a Barber and a time picked)
//   client-done   the Done screen          ("You're booked", Add to calendar)
// The Done screen needs a real Booking: the script books one on demo-shop with a throwaway
// phone number, takes the picture, then deletes that Booking, its outbox rows and the Client.
// Each picture is saved as AVIF and WebP (the browser picks) plus a JPEG fallback, at 2 widths.
//
// Needs `npm run dev` running and DATABASE_URL in .env.local. Re-run when the Client pages change:
//   npm run landing:shots
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { config } from "dotenv";
import postgres from "postgres";
import sharp from "sharp";

config({ path: ".env.local", quiet: true });

const base = process.env.SITE ?? "http://localhost:3000";
const out = fileURLToPath(new URL("../public/landing/shots/", import.meta.url));
await mkdir(out, { recursive: true });

const WIDTHS = [400, 800];
const PHONE_DIGITS = `646555${String(1000 + Math.floor(Math.random() * 9000))}`;
const PHONE = `(${PHONE_DIGITS.slice(0, 3)}) ${PHONE_DIGITS.slice(3, 6)}-${PHONE_DIGITS.slice(6)}`;

/** Saves one screenshot as name-400/800 .avif, .webp and .jpg. */
async function save(png, name) {
  for (const w of WIDTHS) {
    const img = sharp(png).resize({ width: w });
    await img.clone().avif({ quality: 55, effort: 6 }).toFile(`${out}${name}-${w}.avif`);
    await img.clone().webp({ quality: 78 }).toFile(`${out}${name}-${w}.webp`);
    await img.clone().jpeg({ quality: 80, mozjpeg: true }).toFile(`${out}${name}-${w}.jpg`);
  }
  console.log(`saved ${name}`);
}

// The Next.js dev badge (bottom left) must not end up in the pictures.
const hideDevBadge = (page) => page.evaluate(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()));
const shoot = async (page) => {
  await hideDevBadge(page);
  await page.waitForTimeout(900); // let entrances and image fades settle
  return page.screenshot({ animations: "disabled" });
};

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "en-US",
  colorScheme: "dark",
  reducedMotion: "reduce",
});
const page = await ctx.newPage();

try {
  // 1. The Shop's home page, what the QR code opens.
  await page.goto(`${base}/b/demo-shop`);
  await page.getByRole("link", { name: /book/i }).first().waitFor();
  await save(await shoot(page), "client-home");

  // 2. The one-screen booking: a haircut, Dre, the first free time.
  await page.goto(`${base}/b/demo-shop/book`);
  const haircuts = page.getByRole("list", { name: "Choose a haircut" });
  const changeHaircut = page.getByRole("button", { name: "Change haircut" });
  await haircuts.or(changeHaircut).first().waitFor();
  if (!(await haircuts.isVisible())) await changeHaircut.click();
  await haircuts.getByRole("button", { name: /^Haircut\b/ }).first().click();
  await page.getByRole("button", { name: "Change barber" }).click();
  await page.getByRole("list", { name: "Choose your barber" }).getByRole("button", { name: /Dre/ }).first().click();
  for (let i = 0; i < 14; i++) {
    const slot = page.locator("main .c-time").first();
    const next = page.getByRole("button", { name: "Next free day" });
    await slot.or(next).first().waitFor();
    if (await slot.isVisible()) {
      await slot.click();
      break;
    }
    await next.click();
  }
  // Barber, haircut, day and the picked time in view, with the sticky confirm bar under them.
  // The "Barber" heading sits just under the floating nav.
  await page.getByRole("button", { name: "Change barber" }).evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 92);
  });
  await save(await shoot(page), "client-book");

  // 3. Book it (pay at the shop), then the Done screen.
  await page.getByLabel("Your name").fill("Marcus");
  await page.getByLabel("Mobile phone").fill(PHONE);
  const confirm = page.locator('main form button[type=submit][data-pay="in_person"]');
  await confirm.waitFor();
  await page.waitForFunction((el) => !el.disabled, await confirm.elementHandle(), { timeout: 20_000 });
  await confirm.click();
  await page.getByRole("heading", { name: "You're booked" }).waitFor({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await save(await shoot(page), "client-done");
} finally {
  await browser.close();
  // Remove the Booking made for the Done screen, before the dispatcher can send anything.
  const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  const phone = `+1${PHONE_DIGITS}`;
  const clients = sql`select c.id from public.clients c join public.shops s on s.id = c.shop_id
    where s.slug = 'demo-shop' and c.phone_e164 = ${phone}`;
  await sql`delete from public.outbox where booking_id in (select id from public.bookings where client_id in (${clients}))`;
  await sql`delete from public.bookings where client_id in (${clients})`;
  await sql`delete from public.clients c using public.shops s where s.id = c.shop_id and s.slug = 'demo-shop' and c.phone_e164 = ${phone}`;
  await sql.end();
}
console.log("saved to public/landing/shots/");
