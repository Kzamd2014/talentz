import { expect, test } from "@playwright/test";

test("home page loads and shows the product name", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Talentz");
  await expect(
    page.getByRole("heading", { level: 1, name: "Talentz" }),
  ).toBeVisible();
});

test("home page can be reached with the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sign-in$/);
});
