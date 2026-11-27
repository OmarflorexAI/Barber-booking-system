import { expect, test } from "@playwright/test";

/**
 * The Client home (/b/<shopSlug>, PRD "Simplified flow" R4 to R7): its buttons open booking
 * with the choice already made. Read-only: runs against the demo Shop (supabase/seed.sql)
 * and books nothing.
 */
const HOME = "/b/demo-shop";

test("the main button opens booking with any available barber", async ({ page }) => {
  await page.goto(HOME);
  await expect(page.getByRole("heading", { level: 1, name: "Fresh Cuts Barbershop" })).toBeVisible();
  await page.getByRole("link", { name: "Book your cut" }).click();
  await expect(page).toHaveURL(/\/b\/demo-shop\/book\?barber=any$/);
  await expect(page.getByRole("heading", { name: "Choose a service" })).toBeVisible();
  // The barber is already chosen: a service goes straight to the times.
  await page.getByRole("button", { name: /^Haircut\b/ }).first().click();
  await expect(page.getByRole("heading", { name: "Pick a time" })).toBeVisible();
});

test("a barber card books with that barber", async ({ page }) => {
  await page.goto(HOME);
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Carlos" }) });
  // A real availability line, never a rating or a count.
  await expect(card).toContainText(/Available today|Next: |No openings soon/);
  await card.getByRole("link", { name: "Book with Carlos" }).click();
  await expect(page).toHaveURL(/\/book\?barber=[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Choose a service" })).toBeVisible();
  await page.getByRole("button", { name: /^Haircut\b/ }).first().click();
  await expect(page.getByRole("heading", { name: "Pick a time" })).toBeVisible();
  await expect(page.getByText("Carlos").first()).toBeVisible();

  // Back from the first step shown returns home.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Choose a service" })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
});

test("a haircut card books that haircut", async ({ page }) => {
  await page.goto(HOME);
  await page
    .getByRole("link", { name: /^Haircut\b/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/book\?service=[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Choose your barber" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Any available barber/ })).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
});

test("unknown ids are ignored", async ({ page }) => {
  await page.goto(`${HOME}/book?barber=nope&service=nope`);
  await expect(page.getByRole("heading", { name: "Choose a service" })).toBeVisible();
});
