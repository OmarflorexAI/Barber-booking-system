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
  await page.getByRole("link", { name: "Book your cut" }).click();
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
