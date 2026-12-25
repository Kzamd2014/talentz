import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("record who a change affects, what changes and how much", async ({ page }) => {
  const owner = uniqueEmail("affected");
  await signUp(page, owner, "Affected Co");
  const sql = db();
  let changeId = "";
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    [{ id: changeId }] = await sql`insert into change (org_id, name, start_date) values (${orgId}, 'New rota', '2027-01-10') returning id`;
    await sql`insert into stakeholder (org_id, change_id, name, "group", influence, support, code) values (${orgId}, ${changeId}, 'Quillon Zebedee', 'Warehouse & yard', 3, 3, 'S-1000')`;
  } finally {
    await sql.end();
  }
  await page.goto(`/dashboard/changes/${changeId}`);
  await page.getByRole("link", { name: "Who is affected" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who is affected: New rota");
  await expect(page.locator("main")).not.toContainText("Quillon");

  // A group already on the stakeholder map fills in the form.
  await page.getByTestId("missing-groups").getByRole("link", { name: "Record Warehouse & yard" }).click();
  await expect(page.locator("#affected-group")).toHaveValue("Warehouse & yard");
  await expect(page.locator("#affected-group")).toBeFocused();

  // A refused add keeps what was typed and goes to the sizes.
  await page.locator("#affected-people").fill("40");
  await page.getByRole("button", { name: "Add group" }).click();
  await expect(page.locator("#affected-sizes-error")).toBeVisible();
  await expect(page.locator("#affected-tasks")).toBeFocused();
  await expect(page.locator("#affected-people")).toHaveValue("40");
  await expectAccessible(page);

  await page.locator("#affected-tasks").selectOption("3");
  await page.locator("#affected-tools").selectOption("1");
  await page.locator("#affected-before").fill("Shifts agreed by phone.");
  await page.locator("#affected-after").fill("Shifts picked in an app.");
  await page.getByRole("button", { name: "Add group" }).click();
  await expect(page.getByTestId("affected-status")).toHaveText("Warehouse & yard was added.");
  await expect(page.locator("#affected-group")).toBeFocused();
  await expect(page.locator("#affected-group")).toHaveValue("");
  await expect(page.locator("#affected-tasks")).toHaveValue("0");
  await expect(page.getByTestId("missing-groups")).toHaveCount(0);

  const row = page.getByTestId("impact-table").getByRole("row", { name: /Warehouse & yard/ });
  await expect(row).toContainText("About 40 people");
  await expect(row.getByRole("cell").first()).toHaveText("Large");
  await expect(page.getByTestId("before-after")).toContainText("Shifts picked in an app.");
  await expectAccessible(page);

  await page.setViewportSize({ width: 375, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expectAccessible(page);

  // The change report lists the group and its size, not the notes.
  const affectedUrl = page.url();
  await page.getByRole("link", { name: "change report" }).click();
  const reported = page.getByTestId("report-affected");
  await expect(reported.getByRole("row", { name: /Warehouse & yard/ })).toContainText("Large");
  await expect(reported).not.toContainText("Shifts picked in an app.");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expectAccessible(page);
  await page.goto(affectedUrl);

  // The same group can't be added twice.
  await page.locator("#affected-group").fill("warehouse & YARD");
  await page.locator("#affected-goals").selectOption("1");
  await page.getByRole("button", { name: "Add group" }).click();
  await expect(page.locator("#affected-group-error")).toContainText("already recorded");

  await row.getByRole("link", { name: "Edit Warehouse & yard" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Edit Warehouse & yard");
  await expect(page.locator("#edit-tasks")).toHaveValue("3");
  await expectAccessible(page);
  await page.locator("#edit-tasks").selectOption("2");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("affected-done")).toHaveText("Changes saved.");
  await expect(row.getByRole("cell").first()).toHaveText("Medium");

  await row.getByRole("link", { name: "Edit Warehouse & yard" }).click();
  await page.getByRole("button", { name: "Remove this group" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByTestId("affected-done")).toHaveText("Group removed.");
  await expect(page.getByTestId("impact-table")).toHaveCount(0);
});
