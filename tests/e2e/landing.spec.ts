import { expect, test } from "@playwright/test";
import { DEMO_SLUG } from "../../src/lib/demo";

/** `/` shows the demo shop's customer site (the shop-site template), not an Owner sales page. */
test("/ shows the demo shop's site with a Book now link and no staff entry points", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fresh Cuts Barbershop");
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator('a[href*="/login"], a[href*="/setup"]')).toHaveCount(0);
  const book = page.getByRole("link", { name: /book now/i }).first();
  await expect(book).toHaveAttribute("href", new RegExp(`/b/${DEMO_SLUG}/book`));
});

test("/ has no sideways scroll at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(wide).toBe(false);
});

test("old Spanish addresses forward to the English pages", async ({ page }) => {
  for (const [from, to] of [["/es", /\/$/], ["/es/privacy", /\/privacy$/], ["/es/terms", /\/terms$/]] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  }
});

test("privacy and terms still load", async ({ page }) => {
  for (const path of ["/privacy", "/terms"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  }
});
