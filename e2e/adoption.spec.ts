import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("track adoption measures over time, typed and pasted", async ({ page }) => {
  await signUp(page, uniqueEmail("adoption"), "Adopt Co");
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  const changeUrl = page.url();
  // A readiness round in the change, to mark on the charts.
  await page.getByRole("link", { name: "New assessment for this change" }).click();
  await page.getByRole("radio", { name: /Change readiness/ }).check();
  await page.getByLabel("Assessment name").fill("Rota readiness");
  await page.locator("#round-label").fill("Baseline");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.goto(changeUrl);
  await page.getByRole("link", { name: "Adoption" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Adoption: New rota");
  await expectAccessible(page);

  // A measure can't be about a person.
  await page.locator("#measure-name").fill("Logins by sam@example.com");
  await page.locator("#measure-target").fill("80");
  await page.getByRole("button", { name: "Add measure" }).click();
  await expect(page.locator("#measure-name-error")).toContainText("not a person");
  await expect(page.locator("#measure-name")).toBeFocused();
  await expect(page.locator("#measure-target")).toHaveValue("80");

  await page.locator("#measure-name").fill("Teams using the new rota");
  await page.locator("#measure-unit").fill("%");
  await page.locator("#measure-target").fill("");
  await page.getByRole("button", { name: "Add measure" }).click();
  await expect(page.getByTestId("measure-status")).toHaveText("Teams using the new rota was added.");
  const measure = page.getByTestId("measure");
  await expect(measure.getByRole("heading", { level: 2 })).toHaveText("Teams using the new rota");
  await expect(measure.getByTestId("measure-standing")).toHaveText("No values yet.");

  // One typed value.
  await measure.getByLabel("Date for Teams using the new rota").fill("2027-02-01");
  await measure.getByLabel("Value for Teams using the new rota", { exact: true }).fill("20");
  await measure.getByRole("button", { name: "Add value to Teams using the new rota" }).click();
  await expect(measure.getByTestId("values-table")).toContainText("20%");
  await expect(measure.getByTestId("measure-rounds")).toContainText("Readiness rounds: Baseline (");

  // A paste with bad lines saves nothing and lists each line.
  const paste = measure.getByRole("textbox", { name: "Paste from a spreadsheet for Teams using the new rota" });
  await paste.fill("Date,Teams\n2027-03-01,35\nMarch,40\n2027-04-01,lots");
  await measure.getByRole("button", { name: "Save pasted values for Teams using the new rota" }).click();
  const status = measure.locator("[data-testid^=paste-][data-testid$=-status]");
  await expect(status).toContainText("Nothing was saved");
  await expect(status).toContainText('Line 3: "March" isn\'t a date');
  await expect(status).toContainText('Line 4: "lots" isn\'t a number');
  await expect(paste).toBeFocused();
  await expect(paste).toHaveValue("Date,Teams\n2027-03-01,35\nMarch,40\n2027-04-01,lots");
  await expect(measure.getByTestId("values-table")).not.toContainText("35%");
  await expectAccessible(page);

  await paste.fill("Date,Teams\n2027-03-01,35\n2027-04-01\t62%");
  await measure.getByRole("button", { name: "Save pasted values for Teams using the new rota" }).click();
  await expect(status).toHaveText("Saved 2 values.");
  const rows = measure.getByTestId("values-table").getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toContainText("62%");
  await expect(measure.getByTestId("measure-standing")).toHaveText("Latest: 62% on Apr 1, 2027.");

  // Edit the measure to add a target; the standing compares against it.
  await measure.getByRole("link", { name: "Edit Teams using the new rota" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit Teams using the new rota");
  await expectAccessible(page);
  await page.locator("#edit-target").fill("80");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("adoption-status")).toHaveText("Measure saved.");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(measure.getByTestId("measure-standing")).toHaveText("Latest: 62% on Apr 1, 2027. 18% below the target of 80%.");
  await expectAccessible(page);

  // Remove a value, then delete the measure.
  await measure.getByRole("button", { name: "Remove the value for Feb 1, 2027" }).click();
  await expect(rows).toHaveCount(3);
  await expect(measure.getByTestId("value-removed")).toHaveText("Removed the value for Feb 1, 2027.");
  await expect(measure.getByRole("heading", { level: 2 })).toBeFocused();
  await measure.getByRole("link", { name: "Edit Teams using the new rota" }).click();
  await page.getByRole("button", { name: "Delete measure" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.getByRole("button", { name: "Yes, delete the measure" }).click();
  await expect(page.getByTestId("adoption-status")).toHaveText("Measure deleted.");
  await expect(page.getByTestId("measure")).toHaveCount(0);
});
