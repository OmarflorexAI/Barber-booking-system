import { expect, test } from "@playwright/test";
import { landingText as en } from "../../src/lib/i18n/landing";

/** The landing page that sells Barber Master to Shop Owners: English only, the hero, the demo showcase, setup. */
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

// The showcase after the hero reads demo-shop live (supabase/seed.sql). Read-only: books nothing.
test("the demo showcase's Barber buttons open booking with that Barber picked", async ({ page }) => {
  await page.goto("/");
  const demo = page.locator("#demo");
  await expect(demo.getByRole("heading", { level: 2 })).toHaveText(en.showcase.title);
  // Every card and tile opens the demo Shop's booking page, never anything else under /b/.
  const links = page.locator('a[href*="/b/"]');
  expect(await links.count()).toBeGreaterThan(0);
  for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
    expect(href).toMatch(/^\/b\/demo-shop\/book\?(barber|service)=[0-9a-f-]{36}$/);
  }
  const card = demo.getByRole("article").filter({ has: page.getByRole("heading", { name: "Carlos" }) });
  // A real availability line, never a rating or a count.
  await expect(card).toContainText(/Available today|Next: |No openings soon/);
  const book = card.getByRole("link", { name: en.showcase.bookWith("Carlos") });
  expect((await book.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await book.click();
  await expect(page).toHaveURL(/\/b\/demo-shop\/book\?barber=[0-9a-f-]{36}$/);
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Carlos");
});

test("a demo haircut tile opens booking with that haircut picked", async ({ page }) => {
  await page.goto("/");
  const tile = page.locator("#demo").getByRole("link", { name: /^Skin fade\b/ });
  await tile.scrollIntoViewIfNeeded();
  await tile.click();
  await expect(page).toHaveURL(/\/b\/demo-shop\/book\?service=[0-9a-f-]{36}$/);
  await expect(page.getByRole("region", { name: "Haircut" })).toContainText("Skin fade");
  await expect(page.getByRole("list", { name: "Choose a haircut" })).toHaveCount(0);
});

test("the hero is a full-bleed photo with the h1 and no buttons", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("#top img").first();
  await expect(hero).toHaveAttribute("loading", "eager");
  await expect(hero).toHaveAttribute("fetchpriority", "high");
  await expect.poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("#top img")).toHaveCount(1);
  await expect(page.locator("#top").getByRole("heading", { level: 1 })).toHaveText(en.heroTitle);
  await expect(page.locator("#top").getByRole("button")).toHaveCount(0);
  await expect(page.locator("#top").getByRole("link")).toHaveCount(0);
  await expect(page.locator('main img[loading="eager"]')).toHaveCount(1);
});

test("the page is hero, demo and setup; the removed sections are gone and no link points at a missing anchor", async ({ page }) => {
  await page.goto("/");
  for (const id of ["top", "demo", "setup"]) await expect(page.locator(`#${id}`)).toHaveCount(1);
  for (const id of ["how", "why", "faq", "contact", "free-month"]) await expect(page.locator(`#${id}`)).toHaveCount(0);
  await expect(page.locator("details")).toHaveCount(0);
  await expect(page.locator("form")).toHaveCount(0);
  await expect(page.getByText(/telegram/i)).toHaveCount(0);
  const hashes = await page.locator('a[href^="#"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!.slice(1)).filter(Boolean));
  expect(hashes.length).toBeGreaterThan(0);
  for (const id of new Set(hashes)) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
});

test("the top bar has the name and exactly one Log in link; Sign up appears nowhere", async ({ page }) => {
  await page.goto("/");
  const bar = page.locator("header");
  await expect(bar).toHaveCount(1);
  await expect(bar.getByRole("link")).toHaveCount(2); // the Barber Master mark (home) and Log in
  await expect(bar.getByRole("link", { name: en.navLogin })).toHaveAttribute("href", "/login");
  await expect(bar.getByRole("button")).toHaveCount(0);
  await expect(page.getByText(/sign.?up/i)).toHaveCount(0);
  await expect(page.locator('a[href*="signup"]')).toHaveCount(0);
  await expect(page.locator("main section").first()).toHaveAttribute("id", "top");
  expect((await page.locator("#top").boundingBox())!.y).toBeLessThanOrEqual(1);
});

test("no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
