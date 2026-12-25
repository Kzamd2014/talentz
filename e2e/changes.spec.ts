import { readFile } from "node:fs/promises";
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

test("group a change's assessments on one timeline", async ({ page }) => {
  await signUp(page, uniqueEmail("changes"), "Change Co");

  // An assessment that already exists, to add later.
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Existing pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "New change project" }).click();
  await expectAccessible(page);
  await page.getByLabel("What is changing (optional)").fill("Sales moves to one system.");
  await page.getByRole("button", { name: "Create change project" }).click();
  // A refused save keeps what was typed and goes to the first field to fix.
  await expect(page.locator("#change-name-error")).toHaveText("Give the change a name.");
  await expect(page.locator("#change-name")).toBeFocused();
  await expect(page.getByLabel("What is changing (optional)")).toHaveValue("Sales moves to one system.");
  await page.locator("#change-name").fill("New CRM");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByLabel("Go-live date (optional)").fill("2037-04-01");
  await page.getByRole("button", { name: "Create change project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New CRM" })).toBeVisible();
  await expect(page.getByTestId("change-dates")).toHaveText("Starts Jan 10, 2027 · Goes live Apr 1, 2037");
  await page.setViewportSize({ width: 320, height: 740 });
  expect((await page.getByRole("link", { name: "Add go-live date to calendar" }).boundingBox())!.width).toBeLessThanOrEqual(288);
  await expectAccessible(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  // The go-live date downloads as a calendar entry, by keyboard too.
  const downloaded = page.waitForEvent("download");
  await page.getByRole("link", { name: "Add go-live date to calendar" }).focus();
  await page.keyboard.press("Enter");
  const file = await readFile(await (await downloaded).path(), "utf8");
  expect(file).toContain("DTSTART;VALUE=DATE:20370401");
  expect(file).toContain("SUMMARY:Go-live: New CRM");

  // A new assessment made for the change.
  await page.getByRole("link", { name: "New assessment for this change" }).click();
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("CRM baseline");
  await page.locator("#round-label").fill("Baseline");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const baselineUrl = page.url().replace(/\/questions$/, "");
  await page.goto(baselineUrl);
  await expect(page.getByTestId("change-link")).toHaveText("Baseline for the change New CRM");
  await expectAccessible(page);
  await page.getByTestId("change-link").getByRole("link").click();

  // And one that already existed.
  await page.getByLabel("Assessment", { exact: true }).selectOption({ label: "Existing pulse" });
  await page.locator("#attach-label").fill("Mid-point");
  await page.getByRole("button", { name: "Add to this change" }).click();
  await expect(page.getByTestId("attach-status")).toHaveText("Added to the timeline.");

  const timeline = page.getByTestId("change-timeline");
  await expect(timeline).toContainText("Change starts");
  await expect(timeline).toContainText("BaselineCRM baseline");
  await expect(timeline).toContainText("Mid-pointExisting pulse");
  await expect(timeline.getByRole("listitem").last()).toContainText("Go-live");
  await expectAccessible(page);
  await expect(page).toHaveTitle("New CRM · Change project · Talentz");

  // Take one out again with the keyboard; it stays on the dashboard.
  await expect(timeline.getByRole("link", { name: "See readiness for CRM baseline" })).toBeVisible();
  await page.getByRole("button", { name: "Edit label for Existing pulse" }).click();
  await page.getByRole("button", { name: /Remove from change.*Existing pulse/ }).focus();
  await page.keyboard.press("Enter");
  await expect(timeline).not.toContainText("Existing pulse");
  await expect(page.getByTestId("timeline-status")).toContainText("Existing pulse was taken out of this change");
  await expect(page.getByRole("heading", { name: "Timeline" })).toBeFocused();
  await page.goto("/dashboard");
  await expect(page.getByTestId("change-list")).toContainText("New CRM");
  await expect(page.getByTestId("change-list")).toContainText("1 assessment");
  await expect(page.getByRole("link", { name: "Existing pulse" })).toBeVisible();
  await expectAccessible(page);

  // Deleting the change keeps its assessments.
  await page.getByTestId("change-list").getByRole("link", { name: "New CRM" }).click();
  await page.getByRole("link", { name: "Edit details" }).click();
  await expectAccessible(page);
  // A refused edit keeps the other fields as typed.
  await page.locator("#change-name").fill("");
  await page.getByLabel("What is changing (optional)").fill("Edited text");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#change-name")).toBeFocused();
  await expect(page.getByLabel("What is changing (optional)")).toHaveValue("Edited text");

  await page.getByRole("button", { name: "Delete change" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Delete change" })).toBeFocused();
  await page.getByRole("button", { name: "Delete change" }).click();
  await page.getByRole("button", { name: "Yes, delete the change" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: "CRM baseline" })).toBeVisible();
  await expect(page.getByTestId("change-list")).toHaveCount(0);
});
