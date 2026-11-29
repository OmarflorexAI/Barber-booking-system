import { expect, test } from "@playwright/test";

/**
 * The Client home (/b/<shopSlug>, PRD "Simplified flow" R4 to R7): its buttons open the
 * one-screen booking with the choice already made. Read-only: runs against the demo Shop
 * (supabase/seed.sql) and books nothing.
 */
const HOME = "/b/demo-shop";

test("the main button opens booking with any available barber", async ({ page }) => {
  await page.goto(HOME);
  await expect(page.getByRole("heading", { level: 1, name: "Fresh Cuts Barbershop" })).toBeVisible();
  await page.getByRole("link", { name: "Book now" }).first().click();
  await expect(page).toHaveURL(/\/b\/demo-shop\/book\?barber=any$/);
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Any available barber");
  // No haircut yet: the list is open and the times wait for one.
  await expect(page.getByText("Choose a haircut to see the free times.")).toBeVisible();
  await page.getByRole("list", { name: "Choose a haircut" }).getByRole("button", { name: /^Haircut\b/ }).first().click();
  await expect(page.locator("main .c-time").first()).toBeVisible();
});

test("a barber card books with that barber", async ({ page }) => {
  await page.goto(HOME);
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Carlos" }) });
  // A real availability line, never a rating or a count.
  await expect(card).toContainText(/Available today|Next: |No openings soon/);
  await card.getByRole("link", { name: "Book with Carlos" }).click();
  await expect(page).toHaveURL(/\/book\?barber=[0-9a-f-]{36}$/);
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Carlos");
  await page.getByRole("list", { name: "Choose a haircut" }).getByRole("button", { name: /^Haircut\b/ }).first().click();
  await expect(page.locator("main .c-time").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Your booking" })).toContainText("Carlos");

  // Back returns home.
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
});

test("a haircut card books that haircut, and Change offers only Barbers who do it", async ({ page }) => {
  await page.goto(HOME);
  await page
    .getByRole("link", { name: /^Haircut\b/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/book\?service=[0-9a-f-]{36}$/);
  await expect(page.getByRole("region", { name: "Haircut" })).toContainText("Haircut");
  await expect(page.getByRole("list", { name: "Choose a haircut" })).toHaveCount(0);
  await page.getByRole("button", { name: "Change barber" }).click();
  await expect(page.getByRole("list", { name: "Choose your barber" }).getByRole("button", { name: /Any available barber/ })).toBeVisible();
  // The day row scrolls inside itself: the page never scrolls sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
});

test("unknown ids are ignored", async ({ page }) => {
  await page.goto(`${HOME}/book?barber=nope&service=nope`);
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Any available barber");
  await expect(page.getByRole("list", { name: "Choose a haircut" })).toBeVisible();
});

test("the shop site: hero Book button, Visit section, labeled sample reviews, no login or navbar", async ({ page }) => {
  await page.goto(HOME);
  const hero = page.locator("#shop-hero");
  await expect(hero.getByRole("link", { name: "Book now" })).toHaveAttribute("href", /\/book\?barber=any$/);
  await expect(hero).toContainText(/Next free time: /);

  const visit = page.getByRole("region", { name: "Visit us" });
  await expect(visit.getByRole("heading", { name: "Hours" })).toBeVisible();
  await expect(visit.getByRole("link", { name: /Get directions/ })).toHaveAttribute("href", /google\.com\/maps\/search\/\?api=1&query=/);
  await expect(visit.getByRole("link", { name: /^Call / })).toHaveAttribute("href", /^tel:/);

  // The demo shop has fewer than three real reviews: the samples say so.
  await expect(page.getByText("Sample reviews", { exact: true })).toBeVisible();

  // No login link and no navbar anywhere; the footer carries the legal links and the credit.
  await expect(page.locator('a[href^="/login"]')).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Privacy" })).toBeVisible();
  await expect(footer.getByText("Powered by")).toBeVisible();

  // Spanish: the same page, translated.
  await page.getByRole("button", { name: "Español" }).click();
  await expect(hero.getByRole("link", { name: "Reservar ahora" })).toBeVisible();
  await expect(page.getByText("Reseñas de ejemplo", { exact: true })).toBeVisible();
});

test("the phone Book bar appears once the hero is gone, and steps aside for the footer's own", async ({ page }) => {
  await page.goto(HOME);
  const bar = page.locator(".sh-sticky");
  await expect(bar).not.toHaveAttribute("data-show", "");
  await page.locator("#visit").scrollIntoViewIfNeeded();
  await expect(bar).toHaveAttribute("data-show", "");
  await expect(bar.getByRole("link", { name: "Book now" })).toBeVisible();
  await page.locator("#site-footer").scrollIntoViewIfNeeded();
  await expect(bar).not.toHaveAttribute("data-show", "");
});
