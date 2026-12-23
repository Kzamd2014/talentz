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

test("the 9-box grid shows boxes, movement and a table, prints without notes by default, and starts a plan from a next step", async ({ page }) => {
  const owner = uniqueEmail("grid-owner");
  await signUp(page, owner, "Grid Co");
  const tag = Date.now().toString(36);
  let reviewId = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [sales] = await sql`insert into team (org_id, name) values (${orgId}, 'Sales') returning id`;
    const [ops] = await sql`insert into team (org_id, name) values (${orgId}, 'Ops') returning id`;
    const ids: Record<string, string> = {};
    for (const [name, team] of [["Ana Diaz", sales.id], ["Ben Okafor", sales.id], ["Cy Park", ops.id]]) {
      const code = `P-${Math.floor(1000 + Math.random() * 8999)}`;
      const [p] = await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, ${name}, ${`${name.split(" ")[0].toLowerCase()}-${tag}@grid.test`}, ${code}, ${team}) returning id`;
      ids[name] = p.id;
    }
    const [first] = await sql`insert into talent_review (org_id, name, review_on, status, closed_at) values (${orgId}, 'Mid-year', '2026-06-01', 'closed', now()) returning id`;
    await sql`insert into talent_review_team (review_id, team_id) values (${first.id}, ${sales.id})`;
    await sql`insert into talent_placement (review_id, person_id, team_id, performance, potential) values
      (${first.id}, ${ids["Ana Diaz"]}, ${sales.id}, 'medium', 'medium'), (${first.id}, ${ids["Ben Okafor"]}, ${sales.id}, 'high', 'high')`;
    const [second] = await sql`insert into talent_review (org_id, name, review_on, previous_review_id) values (${orgId}, 'Year-end', '2026-12-01', ${first.id}) returning id`;
    reviewId = second.id;
    await sql`insert into talent_review_team (review_id, team_id) values (${second.id}, ${sales.id}), (${second.id}, ${ops.id})`;
    await sql`insert into talent_placement (review_id, person_id, team_id, performance, potential, note) values
      (${second.id}, ${ids["Ana Diaz"]}, ${sales.id}, 'high', 'high', 'Private note about Ana'),
      (${second.id}, ${ids["Ben Okafor"]}, ${sales.id}, 'medium', 'high', ''),
      (${second.id}, ${ids["Cy Park"]}, ${ops.id}, null, null, '')`;
  } finally {
    await sql.end();
  }

  await page.goto(`/dashboard/reviews/${reviewId}`);
  await page.getByRole("link", { name: "See the 9-box grid and report" }).click();
  await expect(page.getByRole("heading", { name: "Year-end: 9-box grid", level: 1 })).toBeVisible();
  await expect(page.getByTestId("grid-summary")).toContainText("2 placed, 1 not placed");
  // The review page just left stays hidden in the document, with its own copy of the note.
  await expect(page.getByTestId("placement-limits").filter({ visible: true })).toContainText("not a test result");
  await expect(page.getByRole("heading", { name: /^Box 1, Ready for more/ })).toBeVisible();
  await expect(page.getByTestId("box-1")).toContainText("High performance, high potential");
  await expect(page.getByTestId("box-1")).toContainText("Ana Diaz");
  await expect(page.getByTestId("box-1")).toContainText("Moved up");
  await expect(page.getByTestId("box-2")).toContainText("Ben Okafor");
  await expect(page.getByTestId("movement-summary")).toContainText("Moved up");
  await expect(page.getByTestId("grid-table")).toContainText("was 5. Steady core");
  await expect(page.getByTestId("not-placed")).toContainText("Cy Park");
  await expect(page.locator("body")).not.toContainText("Private note about Ana");
  await expectAccessible(page);

  // On a narrow screen each box still says where it sits.
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(page.getByTestId("box-3")).toContainText("Low performance, high potential");
  await page.setViewportSize({ width: 1280, height: 720 });

  // Print: no notes unless turned on.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText("Notes left out.")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.getByTestId("notes-toggle").click();
  await expect(page.getByTestId("grid-table")).toContainText("Private note about Ana");
  await expect(page.getByTestId("notes-toggle")).toHaveText("Leave notes out");
  await expectAccessible(page);

  // Team filter.
  await page.getByRole("navigation", { name: "Teams" }).getByRole("link", { name: "Ops" }).click();
  await expect(page.getByRole("heading", { name: "Year-end: 9-box grid, Ops", level: 1 })).toBeVisible();
  await expect(page.getByTestId("grid-summary")).toContainText("0 placed, 1 not placed");
  await page.getByRole("navigation", { name: "Teams" }).getByRole("link", { name: "All teams" }).click();
  await expect(page.getByRole("heading", { name: "Year-end: 9-box grid", level: 1 })).toBeVisible();

  // A next step opens a new plan with the step ready to edit, by keyboard.
  await page.getByRole("button", { name: "Start a plan with next step for Ben Okafor" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard\/plans\/[0-9a-f-]{36}\?review=/);
  await expect(page.getByTestId("next-step-hint")).toContainText("Focus development on the one or two gaps that hold their results back.");
  await expect(page.locator("#new-goal-why")).toHaveValue("");
  // With no AI key, suggestions for the step come from Talentz's own wording.
  await expect(page.locator("#add-goal-heading")).toBeFocused();
  await page.getByRole("button", { name: "Suggest actions for this step" }).click();
  await expect(page.getByTestId("next-step-ideas")).toContainText("Focus development on the one or two gaps");
  await expectAccessible(page);
});
