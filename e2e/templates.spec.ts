import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function accessible(page: Page, name: string) {
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(async () => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`), name).toEqual([]);
  }).toPass({ timeout: 10_000 });
}

async function noSidewaysScroll(page: Page) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize(size);
}

test("save a survey as a template, share it as a file, and add it in another organization", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await signUp(page, uniqueEmail("pack-from"), "Fernhill Foods");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Fernhill Foods pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.getByRole("textbox", { name: "Statement 1" }).first().fill("I am proud to work at Fernhill Foods.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();

  await page.getByRole("link", { name: "Save as a template" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Save as a template" })).toBeVisible();
  await expect(page.getByTestId("template-contents")).toContainText("I am proud to work at our organization.");
  await expect(page.getByTestId("cleaning-notes")).toBeVisible();
  await accessible(page, "save as a template");
  await page.locator("#template-name").fill("");
  await page.getByRole("button", { name: "Save to your templates" }).click();
  await expect(page.locator("#template-name")).toBeFocused();
  await page.locator("#template-name").fill("Shared pulse");
  await page.getByRole("button", { name: "Save to your templates" }).click();
  await expect(page.getByTestId("template-done")).toBeFocused();
  await expect(page.getByRole("heading", { level: 1, name: "Shared pulse" })).toBeVisible();
  await accessible(page, "template");

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download as a file" }).click()]);
  expect(download.suggestedFilename()).toBe("talentz-template-shared-pulse.json");
  const file = await download.path();
  expect(readFileSync(file, "utf8")).not.toMatch(/Fernhill|example\.com/);

  // Someone at another organization reads it through and adds it.
  const other = await browser.newContext();
  const them = await other.newPage();
  await signUp(them, uniqueEmail("pack-to"), "Other Co");
  await them.goto("/dashboard/templates");
  await accessible(them, "templates");
  await noSidewaysScroll(them);
  await them.getByRole("button", { name: "Download ticked templates as one file" }).click();
  await expect(them.getByTestId("templates-done")).toContainText("Tick between");
  await them.getByRole("link", { name: "Add from a file" }).click();
  await them.locator("#pack-file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("not json") });
  await expect(them.getByTestId("pack-status")).toContainText("isn't a Talentz template file");
  await expect(them.getByTestId("pack-status")).toBeFocused();
  await them.locator("#pack-file").setInputFiles(file);
  await expect(them.locator("#pack-preview-heading")).toBeFocused();
  await expect(them.getByTestId("pack-preview")).toContainText("I am proud to work at our organization.");
  await accessible(them, "add templates from a file");
  await expect(them.getByRole("heading", { level: 3, name: "Shared pulse" })).toBeVisible();
  await noSidewaysScroll(them);
  await them.getByRole("button", { name: "Add 1 template" }).click();
  await expect(them.getByTestId("pack-done")).toBeFocused();

  await them.getByRole("link", { name: "Shared pulse" }).click();
  await them.getByRole("link", { name: "Start an assessment with it" }).click();
  await expect(them.getByRole("radio", { name: /Shared pulse/ })).toBeChecked();
  await them.getByLabel("Assessment name").fill("Autumn");
  await them.getByRole("button", { name: "Create draft" }).click();
  await expect(them.getByRole("textbox", { name: "Statement 1" }).first()).toHaveValue("I am proud to work at our organization.");

  // The same file again is recognized; then the template is deleted.
  // Through the link, so the page is ready for the file (a fresh load may not be yet).
  await them.goto("/dashboard/templates");
  await them.getByRole("link", { name: "Add from a file" }).click();
  await expect(them.getByRole("heading", { level: 1, name: "Add templates from a file" })).toBeVisible();
  await them.locator("#pack-file").setInputFiles(file);
  await expect(them.getByTestId("pack-notes")).toContainText("You already have this template");
  await expect(them.getByRole("checkbox", { name: "Shared pulse" })).not.toBeChecked();
  await them.goto("/dashboard/templates");
  await them.getByRole("link", { name: "Shared pulse" }).click();
  await them.getByRole("button", { name: "Delete" }).click();
  await them.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(them.getByTestId("templates-done")).toContainText("Template deleted");
  await expect(them.getByTestId("templates-own")).toContainText("None yet");
  await other.close();
});
