import { expect, test } from "@playwright/test";

/** Public sign-up is closed (src/lib/signup.ts): /login is log in only and /setup goes back to it. */
test("login has no sign-up mode and /setup redirects to /login", async ({ page }) => {
  await page.goto("/login?mode=signup");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Continue with Google/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/login$/);
});
