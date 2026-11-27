import { expect, type Page } from "@playwright/test";

/**
 * Helpers for the one-screen booking at /b/<shopSlug>/book (simplified flow): Barber and
 * haircut sit at the top with a "Change" control, then the day row and the free times.
 * English labels: the e2e browser runs in en-US.
 */

/** Opens the Barber list and picks one ("Any available barber" or a Barber's name). */
export async function chooseBarber(page: Page, name: RegExp | string) {
  await page.getByRole("button", { name: "Change barber" }).click();
  await page.getByRole("list", { name: "Choose your barber" }).getByRole("button", { name }).first().click();
}

/** Picks a haircut from the list (open when none is preset; else opened with "Change"). */
export async function chooseHaircut(page: Page, name: RegExp | string) {
  const list = page.getByRole("list", { name: "Choose a haircut" });
  const change = page.getByRole("button", { name: "Change haircut" });
  await expect(list.or(change)).toBeVisible();
  if (!(await list.isVisible())) await change.click();
  await list.getByRole("button", { name }).first().click();
}

/** The free-time buttons ("9:00 AM"). */
export const timeButtons = (page: Page) => page.locator("main .c-time");

/**
 * Picks the first free time. The screen opens on the first day with one; when the day shown
 * has none, "Next free day" moves on. Returns the time's label.
 */
export async function pickFirstTime(page: Page): Promise<string> {
  for (let i = 0; i < 14; i++) {
    const slot = timeButtons(page).first();
    const next = page.getByRole("button", { name: "Next free day" });
    await expect(slot.or(next)).toBeVisible();
    if (await slot.isVisible()) {
      const label = (await slot.textContent())!.trim();
      await slot.click();
      await expect(slot).toHaveAttribute("aria-pressed", "true");
      return label;
    }
    await next.click();
  }
  throw new Error("no free time found");
}

/** Fills name and phone (and clears anything remembered on the device first). */
export async function fillDetails(page: Page, name: string, phone: string) {
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Mobile phone").fill(phone);
}

/** The submit button for paying at the Shop: "Confirm for 2:00 PM", or "Pay at the shop" when the Shop takes card payments. */
export const confirmButton = (page: Page) => page.locator('main form button[type=submit][data-pay="in_person"]');
