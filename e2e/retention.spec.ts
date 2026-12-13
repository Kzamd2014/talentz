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

test("an owner sets how long data is kept, and removes a person after downloading their data", async ({ page }) => {
  await signUp(page, uniqueEmail("owner"), "Keep Co");

  await page.goto("/dashboard/settings");
  const days = page.getByLabel("Survey email addresses and private links");
  await expect(days).toHaveValue("30");
  await expect(page.getByLabel("Word-for-word comments")).toHaveValue("24");
  await days.fill("0");
  await page.getByRole("button", { name: "Save how long data is kept" }).click();
  await expect(page.getByText("Enter a whole number of days from 1 to 3650.")).toBeVisible();
  await expect(days).toBeFocused();
  await expectAccessible(page);
  await days.fill("14");
  await page.getByRole("button", { name: "Save how long data is kept" }).click();
  await expect(page.getByTestId("retention-status")).toHaveText("Saved. The daily cleanup uses these from now on.");
  await page.reload();
  await expect(page.getByLabel("Survey email addresses and private links")).toHaveValue("14");

  // A person, their data downloaded, then removed.
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Robin Vale");
  await page.locator("#person-email").fill("robin@keep.test");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Robin Vale was added.");
  await page.getByRole("link", { name: "Edit Robin Vale" }).click();
  await expect(page.getByRole("heading", { name: "Edit Robin Vale" })).toBeVisible();
  await expectAccessible(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "download what Talentz holds about them" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("talentz-robin-vale.json");
  const saved = JSON.parse(await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8")));
  expect(saved.person).toMatchObject({ name: "Robin Vale", email: "robin@keep.test" });
  await page.getByRole("button", { name: "Remove from the list" }).click();
  await page.getByRole("button", { name: "Yes, remove them" }).click();
  await expect(page.getByTestId("people-done")).toHaveText("Removed from the list.");

  // The activity record says what happened without naming them.
  await page.goto("/dashboard/settings");
  const activity = page.getByTestId("activity-table");
  await expect(activity).toContainText("removed someone from the people list");
  await expect(activity).toContainText("changed how long data is kept");
  await expect(activity).not.toContainText("Robin");
});
