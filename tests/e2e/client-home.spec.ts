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
  // One screen: the barber is already chosen, so a haircut shows the free times.
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Any available barber");
  await page.getByRole("list", { name: "Choose a haircut" }).getByRole("button", { name: /^Haircut\b/ }).first().click();
  await expect(page.getByRole("region", { name: "Time" }).getByRole("button").first()).toBeVisible();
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
  await expect(page.getByRole("region", { name: "Time" }).getByRole("button").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Your booking" })).toContainText("Carlos");

  // Back returns home.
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
  // The haircut is chosen and "any available barber" is the default, so the times show right away.
  await expect(page.getByRole("region", { name: "Haircut" }).getByRole("button", { name: "Change haircut" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Any available barber");
  await expect(page.getByRole("region", { name: "Time" }).getByRole("button").first()).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
});

test("unknown ids are ignored", async ({ page }) => {
  await page.goto(`${HOME}/book?barber=nope&service=nope`);
  await expect(page.getByRole("region", { name: "Barber" })).toContainText("Any available barber");
  await expect(page.getByRole("list", { name: "Choose a haircut" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Time" })).toHaveCount(0);
});
