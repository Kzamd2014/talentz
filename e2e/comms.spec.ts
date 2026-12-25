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
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("plan messages and training for a change, and rehearse one", async ({ page }) => {
  const owner = uniqueEmail("comms");
  await signUp(page, owner, "Comms Co");
  const sql = db();
  let changeId = "";
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    [{ id: changeId }] = await sql`insert into change (org_id, name, start_date, go_live_date) values (${orgId}, 'New rota', ${inDays(-5)}, ${inDays(60)}) returning id`;
    await sql`insert into change_impact (org_id, change_id, "group", sizes) values (${orgId}, ${changeId}, 'Warehouse', ${sql.json({ tools: 3 })})`;
  } finally {
    await sql.end();
  }
  await page.goto(`/dashboard/changes/${changeId}`);
  await page.getByRole("link", { name: "Messages and training" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Messages and training: New rota");

  // A group with a large change and nothing planned fills in the form.
  await page.getByTestId("uncovered").getByRole("link", { name: "add training for Warehouse" }).click();
  await expect(page.locator("#comm-audience")).toHaveValue("Warehouse");
  await expect(page.locator("#comm-kind")).toHaveValue("training");
  await expect(page.locator("#comm-title")).toBeFocused();
  await page.getByRole("button", { name: "Add to the plan" }).click();
  await expect(page.locator("#comm-title-error")).toBeVisible();
  await expect(page.locator("#comm-audience")).toHaveValue("Warehouse");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Add 6 suggestions" }).click();
  await expect(page.getByTestId("suggest-status")).toContainText("6 suggestions were added");
  await expect(page.getByTestId("suggest-status")).toBeFocused();
  await expect(page.getByTestId("uncovered")).toHaveCount(0);
  await expect(page.getByTestId("comm")).toHaveCount(6);
  await expectAccessible(page);

  await page.locator("#comm-title").fill("Quick word");
  await page.locator("#comm-onDate").fill(inDays(-2));
  await page.getByRole("button", { name: "Add to the plan" }).click();
  await expect(page.getByTestId("comm-status")).toHaveText('"Quick word" was added.');
  const quick = page.getByTestId("comm").filter({ hasText: "Quick word" });
  await expect(quick).toContainText("Overdue");
  await quick.getByRole("button", { name: "Mark done Quick word" }).click();
  await expect(quick).toContainText("Done");
  await expect(quick).not.toContainText("Overdue");
  await expect(page.getByTestId("comms-count")).toHaveText("1 of 7 done");

  await page.setViewportSize({ width: 375, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expectAccessible(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  // Rehearse a planned message, then keep the edited draft.
  await page.getByRole("link", { name: "Rehearse What changes for Warehouse" }).click();
  await expect(page.getByTestId("rehearsal-planned")).toContainText("for Warehouse");
  const draft = page.getByLabel("Your draft announcement");
  await expect(draft).toHaveValue(/tools and systems \(large\)/);
  await draft.fill("From March you will pick your shifts in an app instead of by phone. We will practice together first.");
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.getByRole("heading", { name: "How it might land" })).toBeVisible();
  await page.getByRole("button", { name: "Save draft to the plan" }).click();
  await expect(page.getByTestId("rehearsal-status")).toHaveText("Draft saved to your plan.");
  await expectAccessible(page);

  // A save that never arrives says so, and nothing claims it was saved.
  await draft.press("End");
  await draft.pressSequentially(" MORE");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Save draft to the plan" }).click();
  await expect(page.locator("#rehearsal-error")).toContainText("nothing was saved");
  await expect(page.getByTestId("rehearsal-status")).toHaveText("");
  await expect(draft).toHaveValue(/MORE$/);
  await page.context().setOffline(false);
  await page.getByRole("link", { name: "Messages and training" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Messages and training: New rota");
  const planned = page.getByTestId("comm").filter({ hasText: "What changes for Warehouse" });
  await planned.getByText("What it says").click();
  await expect(planned).toContainText("pick your shifts in an app");

  await planned.getByRole("link", { name: "Edit What changes for Warehouse" }).click();
  await expect(page.locator("#edit-body")).toHaveValue(/pick your shifts in an app/);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Remove from the plan" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByTestId("comms-done")).toHaveText("Removed from the plan.");
  await expect(page.getByTestId("uncovered")).toContainText("Warehouse");
});
