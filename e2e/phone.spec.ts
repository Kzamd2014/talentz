import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

test.use({ viewport: { width: 375, height: 800 } });

/** Wide tables scroll inside their own box; the page itself never scrolls sideways. */
async function expectFitsScreen(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBe(0);
}

test("pages with wide tables fit a phone screen", async ({ page }) => {
  await signUp(page, uniqueEmail("phone"), "Phone Co");
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New CRM");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change" }).click();
  await page.getByRole("link", { name: "Stakeholder map" }).click();
  await page.locator("#stakeholder-name").fill("Head of Sales");
  await page.locator("#stakeholder-influence").selectOption("5");
  await page.locator("#stakeholder-support").selectOption("2");
  await page.getByRole("button", { name: "Add to the map" }).click();
  await expect(page.getByTestId("stakeholder-table")).toContainText("Head of Sales");
  await expectFitsScreen(page);

  // A table wider than the screen can be reached and scrolled with the keyboard.
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Alexandria Featherstonehaugh");
  await page.locator("#person-email").fill("alexandria.featherstonehaugh@example.com");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("people-table")).toContainText("Alexandria");
  await expect(page.getByRole("region", { name: "Table of people" })).toHaveAttribute("tabindex", "0");
  await expectFitsScreen(page);
});

test("every assessment tab shows on a phone", async ({ page }) => {
  await signUp(page, uniqueEmail("phone-tabs"), "Tabs Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByLabel("Assessment name").fill("Team check");
  await page.getByRole("button", { name: "Create draft" }).click();
  const tabs = page.getByRole("navigation", { name: "Assessment sections" }).getByRole("link");
  await expect(tabs.last()).toHaveText("Action plan");
  for (const tab of await tabs.all()) {
    const box = (await tab.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  }
  await expectFitsScreen(page);

  // The smallest phones, and people who zoom in a lot.
  await page.setViewportSize({ width: 320, height: 640 });
  await tabs.filter({ hasText: "People and links" }).click();
  await expect(page.locator("#csv")).toBeVisible();
  await expectFitsScreen(page);
});
