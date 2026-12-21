import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectNoAxeViolations(page: import("@playwright/test").Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  }).toPass();
}

test("an owner adds a fairness field, fills it in for a person, and removes it with its values", async ({ page }) => {
  await signUp(page, uniqueEmail("fairness"), "Fair Co");
  await page.goto("/dashboard/settings");
  const section = page.getByRole("region", { name: "Fairness fields (optional)" });
  await expect(section.getByTestId("no-fairness-fields")).toBeVisible();
  await section.getByLabel("Field name").fill("Age band");
  await section.getByLabel("Choices, one per line").fill("Under 30");
  await section.getByRole("button", { name: "Add fairness field" }).click();
  await expect(page.locator("#fairness-new-choices")).toBeFocused();
  await section.getByLabel("Choices, one per line").fill("Under 30\n30 to 49\n50 and over");
  await section.getByRole("button", { name: "Add fairness field" }).click();
  await expect(section.getByTestId("fairness-fields")).toContainText("Age band");
  await expect(section.getByTestId("fairness-added")).toContainText("Field added.");
  await expect(page.locator("#fairness-heading")).toBeFocused();
  await expectNoAxeViolations(page);

  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(uniqueEmail("kim"));
  await page.locator("#person-level").fill("Manager");
  await page.locator("#person-location").fill("Leeds");
  await page.locator("select[id^=person-fairness-]").selectOption("30 to 49");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toContainText("Kim Lee was added.");
  await page.getByRole("link", { name: "Edit Kim Lee" }).click();
  await expect(page.locator("#edit-level")).toHaveValue("Manager");
  await expect(page.locator("#edit-location")).toHaveValue("Leeds");
  await expect(page.locator("select[id^=edit-fairness-]")).toHaveValue("30 to 49");
  await expectNoAxeViolations(page);

  await page.goto("/dashboard/settings");
  await section.getByRole("button", { name: "Remove Age band" }).click();
  await expect(section.getByText("Removing it deletes everyone's Age band values.")).toBeVisible();
  await expect(section.getByRole("button", { name: "Keep it" })).toBeFocused();
  await section.getByRole("button", { name: "Remove Age band and its values" }).click();
  await expect(section.getByTestId("fairness-removed")).toHaveText("Age band removed, with 1 value.");
  await expect(section.getByTestId("no-fairness-fields")).toBeVisible();
  await expect(page.locator("#fairness-heading")).toBeFocused();
});
