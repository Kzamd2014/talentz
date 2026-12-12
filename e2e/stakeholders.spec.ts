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

test("map a change's stakeholders with the keyboard and see who moved", async ({ page }) => {
  await signUp(page, uniqueEmail("stakeholders"), "Map Co");
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New CRM");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New CRM" })).toBeVisible();
  await page.getByRole("link", { name: "Stakeholder map" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stakeholder map: New CRM");
  await expect(page.getByTestId("stakeholder-privacy")).toContainText("never shown to the people who answer surveys");
  await expectAccessible(page);

  // A refused add keeps what was typed and goes to the first field to fix.
  await page.getByLabel("Notes (optional)").fill("Worried about quarter-end.");
  await page.getByRole("button", { name: "Add to the map" }).click();
  await expect(page.locator("#stakeholder-name")).toBeFocused();
  await expect(page.locator("#stakeholder-name-error")).toHaveText("Give a name or role.");
  await expect(page.getByLabel("Notes (optional)")).toHaveValue("Worried about quarter-end.");
  await expectAccessible(page);

  // Keyboard only: type, choose levels with the arrow keys, press Enter.
  await page.locator("#stakeholder-name").fill("Head of Sales");
  await page.locator("#stakeholder-influence").focus();
  await page.keyboard.press("End");
  await page.locator("#stakeholder-support").focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.getByLabel("Planned action (optional)").fill("Meet one to one");
  await page.getByLabel("Planned action (optional)").press("Enter");
  await expect(page.getByTestId("stakeholder-status")).toHaveText("Head of Sales was added to the map.");
  await expect(page.locator("#stakeholder-name")).toBeFocused();
  await expect(page.locator("#stakeholder-name")).toHaveValue("");

  await page.locator("#stakeholder-name").fill("Team leads");
  await page.locator("#stakeholder-influence").selectOption("3");
  await page.locator("#stakeholder-support").selectOption("4");
  await page.getByRole("button", { name: "Add to the map" }).click();
  await expect(page.getByTestId("stakeholder-status")).toHaveText("Team leads was added to the map.");

  const table = page.getByTestId("stakeholder-table");
  const sales = table.getByRole("row", { name: /Head of Sales/ });
  await expect(sales.getByRole("cell").nth(0)).toHaveText("Very high");
  await expect(sales.getByRole("cell").nth(1)).toHaveText("Doubtful");
  await expect(sales.getByRole("rowheader")).toContainText("Focus");
  await expect(table.getByRole("row").nth(2)).toContainText("Team leads");
  await expect(page.getByTestId("stakeholder-grid")).toContainText("Head of Sales");
  await expectAccessible(page);

  // Move them; the table shows the shift.
  await sales.getByRole("link", { name: "Edit Head of Sales" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit Head of Sales");
  await expect(page.locator("#edit-notes")).toHaveValue("Worried about quarter-end.");
  await expectAccessible(page);
  await page.locator("#edit-support").selectOption("4");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stakeholder map: New CRM");
  await expect(page.getByTestId("map-status")).toHaveText("Changes saved.");
  await expect(sales.getByRole("cell").nth(2)).toContainText("Doubtful to Supportive");
  await expect(sales.getByRole("rowheader")).not.toContainText("Focus");

  // Remove one, with a second press.
  await table.getByRole("link", { name: "Edit Team leads" }).click();
  await page.getByRole("button", { name: "Remove from the map" }).click();
  await expect(page.getByRole("button", { name: "Keep them" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Keep them" })).toHaveAccessibleDescription(/Take Team leads off the map\?/);
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove from the map" })).toBeFocused();
  await page.getByRole("button", { name: "Remove from the map" }).click();
  await page.getByRole("button", { name: "Yes, remove them" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stakeholder map: New CRM");
  await expect(page.getByTestId("map-status")).toHaveText("Removed from the map.");
  await expect(table).not.toContainText("Team leads");
});
