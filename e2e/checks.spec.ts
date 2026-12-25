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
const expectFits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
const SPONSOR = ["present", "decides", "example", "leaders", "managers", "doubts", "time", "budget", "priority"];
const RISK = ["reach", "depth", "pace", "past", "trust", "others", "busy"];

test("check sponsor support and risk, and put the gaps in the change plan", async ({ page }) => {
  const owner = uniqueEmail("checks");
  await signUp(page, owner, "Checks Co");
  const sql = db();
  let changeId = "";
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    [{ id: changeId }] = await sql`insert into change (org_id, name, start_date) values (${orgId}, 'New rota', '2027-01-10') returning id`;
    const [{ id: other }] = await sql`insert into change (org_id, name, start_date) values (${orgId}, 'New payroll', '2027-01-20') returning id`;
    for (const id of [changeId, other]) await sql`insert into change_impact (org_id, change_id, "group", sizes) values (${orgId}, ${id}, 'Warehouse', ${sql.json({ tools: 3 })})`;
  } finally {
    await sql.end();
  }
  await page.goto(`/dashboard/changes/${changeId}`);
  await page.getByRole("link", { name: "Sponsor and risk" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sponsor and risk: New rota");
  await page.getByRole("link", { name: "Start the sponsor check" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sponsor check: New rota");

  // A refused save keeps the answers and goes to the first question without one.
  for (const key of SPONSOR.slice(1)) await page.locator(`#${key}-0`).check();
  await page.getByRole("button", { name: "See the result" }).click();
  await expect(page.locator("#present-error")).toBeVisible();
  await expect(page.locator("#present-0")).toBeFocused();
  await expect(page.locator("#budget-0")).toBeChecked();
  await expectAccessible(page);
  await page.locator("#present-2").check();
  await page.locator("#decides-2").check();
  await page.locator("#budget-unsure").check();
  await page.getByRole("button", { name: "See the result" }).click();
  await expect(page.getByTestId("checks-done")).toHaveText("The sponsor check was saved. Result: Weak sponsor support.");
  await expect(page.locator("#checks-heading")).toBeFocused();
  await expect(page.getByTestId("together")).toHaveCount(0);

  await page.getByRole("link", { name: "Start the risk check" }).click();
  await expect(page.getByTestId("fact-size")).toContainText("lists 1 group for this change. The biggest impact is large.");
  await expect(page.getByTestId("fact-overlap")).toContainText("New payroll (Warehouse)");
  for (const key of RISK) await page.locator(`#${key}-0`).check();
  await page.locator("#pace-1").check();
  await expectAccessible(page);
  await page.getByRole("button", { name: "See the result" }).click();
  await expect(page.getByTestId("risk-result")).toHaveText("Low risk");
  await expect(page.getByTestId("together")).toContainText("low risk, but it can still stall");
  await expectAccessible(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await expectFits(page);
  await expectAccessible(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  // Clear gaps are ticked; the partial one and the open question are not.
  await expect(page.getByTestId("gap")).toHaveCount(4);
  await expect(page.getByRole("checkbox", { name: "Set dates for the sponsor to talk with affected teams" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Find out: budget for training and help" })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Check the go-live date against the work left" }).check();
  // A refused add keeps the boxes as they were left.
  const boxes = page.getByTestId("gap").getByRole("checkbox");
  await boxes.nth(2).uncheck();
  await boxes.nth(1).uncheck();
  await boxes.nth(0).uncheck();
  await page.getByRole("button", { name: "Add to the change plan" }).click();
  await expect(page.getByTestId("gap-status")).toHaveText("Choose at least one action to add.");
  for (const n of [0, 1, 2, 3]) await expect(boxes.nth(n)).not.toBeChecked();
  for (const n of [0, 1, 2]) await boxes.nth(n).check();
  await page.getByRole("button", { name: "Add to the change plan" }).click();
  await expect(page.getByTestId("gap-status")).toContainText("3 actions were added to the change plan. You had no saved plan yet");
  await expect(page.getByTestId("gap-status")).toBeFocused();
  await expect(page.getByTestId("gap")).toHaveCount(1);
  await expect(page.getByTestId("gaps-in-plan").getByRole("listitem")).toHaveCount(3);
  await expectAccessible(page);

  // A long word in the name wraps on a narrow phone.
  const again = db();
  await again`update change set name = 'Digital_transformation_programme_2027' where id = ${changeId}`;
  await again.end();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Digital_transformation");
  await expectFits(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.goto("/dashboard/actions");
  await expect(page.getByText("Agree with the sponsor how decisions get made")).toBeVisible();
  await page.goto(`/dashboard/changes/${changeId}/report`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("main")).toContainText("Check the go-live date against the work left");
  await expect(page.locator("main")).not.toContainText("Agree with the sponsor");
});
