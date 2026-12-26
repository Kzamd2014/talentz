import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");

test("after opening a page with the keyboard, Tab carries on from the top of it", async ({ page }) => {
  await signUp(page, uniqueEmail("place"), "Place Co");

  // A form that ends on another page.
  await page.goto("/dashboard/assessments/new");
  await page.getByLabel("Assessment name").fill("Spring check");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.locator("main")).toBeFocused();
  // Switching to another window and back sends "blur" without focus moving.
  await page.locator("main").dispatchEvent("blur");
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await focused(page)).toContain("Help with this page");
  // Only a stopping place: once left, it is out of the way of clicks.
  await expect(page.locator("main")).not.toHaveAttribute("tabindex");

  // A link inside the page.
  await page.goto("/dashboard/assessments");
  await page.getByRole("link", { name: /Spring check/ }).press("Enter");
  await expect(page).toHaveURL(/\/assessments\/[0-9a-f-]+/);
  await expect(page.locator("main")).toBeFocused();

  // A menu link is still there on the next page, so it keeps focus.
  const menu = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Actions" });
  await menu.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Actions" })).toBeVisible();
  await page.waitForTimeout(400);
  await expect(menu).toBeFocused();
});
