import { config } from "dotenv";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { landingText as en } from "../../src/lib/i18n/landing";

config({ path: ".env.local", quiet: true });

/** The landing page that sells Barber Master to Shop Owners: English only, the free-month form, the demo link. */
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
const TAG = `E2E Lead ${Date.now()}`;

test.afterAll(async () => {
  await sql`delete from public.leads where shop_name like ${`${TAG}%`}`;
  await sql.end();
});

test("opens in English for an English phone", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.heroTitle);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test.describe("Spanish phone", () => {
  test.use({ locale: "es-US" });

  // The browser, not the page, offers Spanish: the page must say it is English, carry no
  // language switch and never opt out of translation.
  test("stays on / in English, so the browser can offer a translation", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.heroTitle);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("link", { name: /español/i })).toHaveCount(0);
    await expect(page.locator('[translate="no"], .notranslate, meta[name="google"][content="notranslate"]')).toHaveCount(0);
  });

  test("Log in opens the login page in Spanish (from the phone's language)", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("footer").getByRole("link", { name: en.staffSignIn })).toHaveAttribute("href", "/login");
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
  });
});

test("old Spanish addresses forward to the English pages", async ({ page }) => {
  for (const [from, to] of [["/es", /\/$/], ["/es/privacy", /\/privacy$/], ["/es/terms", /\/terms$/]] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  }
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("the footer links to the legal pages", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: en.privacy })).toHaveAttribute("href", "/privacy");
  await expect(footer.getByRole("link", { name: en.terms })).toHaveAttribute("href", "/terms");
});

test("/ has its language, description and canonical in the head, and no hreflang", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".landing")).toHaveAttribute("lang", "en");
  await expect(page.locator('head meta[name="description"]')).toHaveAttribute("content", en.metaDescription);
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/?$/);
  await expect(page.locator('head link[rel="alternate"][hreflang]')).toHaveCount(0);
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}");
  const types = (ld["@graph"] as { "@type": string }[]).map((n) => n["@type"]);
  expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite"]));
  expect(JSON.stringify(ld)).not.toMatch(/aggregateRating|review|offers|price/i);
});

test.describe("JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("/ still shows the page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.heroTitle);
    await expect(page.locator('head meta[name="description"]')).toHaveCount(1);
  });
});

test("an Owner leaves their number and the lead is saved", async ({ page }) => {
  const shop = `${TAG} Fresh Cuts`;
  // A new number each run: the same phone within a short window counts as a repeat and isn't saved twice.
  const phone = `(718) 555-01${String(Math.floor(Math.random() * 100)).padStart(2, "0")}`;
  await page.goto("/");
  const form = page.locator("#free-month");
  await form.getByLabel(en.shopName).fill(shop);
  await form.getByLabel(en.ownerName).fill("E2E Owner");
  await form.getByLabel(en.phone).fill(phone);
  const send = form.getByRole("button", { name: en.send, exact: true });
  await expect(send).toBeEnabled(); // waits for the bot check
  await send.click();

  await expect(page.getByRole("status")).toContainText(en.thanksTitle);
  const rows = await sql`select owner_name, locale from public.leads where shop_name = ${shop}`;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ owner_name: "E2E Owner", locale: "en" });
});

test("the landing links to no live booking page (Clients book only from a Shop's own link or QR)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('a[href*="/b/"]')).toHaveCount(0);
  await expect(page.getByText("Try it: tap a service")).toHaveCount(0);
});

test("the hero is a full-bleed photo with the four steps (no phone), and How it works shows real screenshots, lazily", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("#top img").first();
  await expect(hero).toHaveAttribute("loading", "eager");
  await expect(hero).toHaveAttribute("fetchpriority", "high");
  await expect(hero).toHaveAttribute("sizes", "100vw");
  await expect.poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#top img")).toHaveCount(1);
  const steps = page.locator("#top ol > li");
  await expect(steps).toHaveCount(4);
  for (const [i, label] of en.heroSteps.entries()) await expect(steps.nth(i)).toHaveText(label);

  for (const alt of [en.shots.book, en.shots.done]) {
    const shot = page.getByRole("img", { name: alt });
    await expect(shot).toHaveAttribute("loading", "lazy");
    await shot.scrollIntoViewIfNeeded();
    await expect.poll(() => shot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator('main img[loading="eager"]')).toHaveCount(1);
});

test("the story runs in four steps, and every section the nav names exists", async ({ page }) => {
  await page.goto("/");
  const steps = page.locator("#how ol > li");
  await expect(steps).toHaveCount(4);
  for (const [i, step] of en.how.entries()) await expect(steps.nth(i)).toContainText(step.title);
  for (const id of ["how", "setup", "pricing", "faq", "contact"]) await expect(page.locator(`#${id}`)).toHaveCount(1);
  // The retired pretend phone is gone, and the copy names no channel we are about to drop.
  await expect(page.getByText(/telegram/i)).toHaveCount(0);
});

test("no sideways scroll at 360px, and the hero's buttons are big enough to tap", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  for (const name of [en.heroCta, en.heroHow]) {
    const box = await page.locator("#top").getByRole("link", { name, exact: true }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test("the questions open one at a time", async ({ page }) => {
  await page.goto("/");
  const [first, second] = [en.faq[0].q, en.faq[1].q].map((q) => page.locator("details", { has: page.getByText(q, { exact: true }) }));
  await expect(first).toHaveAttribute("open", "");
  await second.locator("summary").click();
  await expect(second).toHaveAttribute("open", "");
  await expect(first).not.toHaveAttribute("open", "");
});
