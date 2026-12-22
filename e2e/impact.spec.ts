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

test("the impact dashboard shows an empty state, then headlines, what moved and trends with tables", async ({ page }) => {
  const owner = uniqueEmail("impact");
  await signUp(page, owner, "Impact Co");
  await page.goto("/dashboard/impact");
  await expect(page.getByRole("heading", { name: "Impact", level: 1 })).toBeVisible();
  await expect(page.getByTestId("impact-empty")).toContainText("Impact shows change over time, so it needs at least two rounds of something");
  await expectAccessible(page);

  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [c] = await sql`insert into change (org_id, name, start_date) values (${orgId}, 'New rota', '2026-06-01') returning id`;
    const [m] = await sql`insert into adoption_measure (org_id, change_id, name, unit, target) values (${orgId}, ${c.id}, 'Shifts swapped in the app', '%', 80) returning id`;
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
    await sql`insert into adoption_value (measure_id, recorded_on, value) values (${m.id}, ${daysAgo(90).toISOString().slice(0, 10)}, 55), (${m.id}, ${daysAgo(30).toISOString().slice(0, 10)}, 72)`;
    await sql`insert into bench_snapshot (org_id, taken_at, roles, ready_now, no_successor) values
      (${orgId}, ${daysAgo(120)}, 6, 2, 3), (${orgId}, ${daysAgo(1)}, 6, 4, 2)`;
  } finally {
    await sql.end();
  }

  await page.reload();
  await expect(page.getByTestId("impact-cards")).toContainText("4 of 6 key roles have a successor ready now");
  await expect(page.getByTestId("impact-cards")).toContainText("Shifts swapped in the app: 72% of the 80% target");
  const moved = page.getByTestId("impact-moved");
  await expect(moved).toContainText("Shifts swapped in the app is at 72% against a target of 80%, up from 55% in");
  await expect(moved).toContainText("4 of 6 key roles have a successor ready now, up from 2 in");
  await expect(moved).toContainText("2 key roles have no successor named yet.");
  await expect(page.getByRole("region", { name: "Figures for Adoption: Shifts swapped in the app" })).toContainText("72%");
  await expect(page.getByTestId("impact-trend").first()).toContainText("by round:");
  await expectAccessible(page);

  // Filtering by the change keeps its figures.
  await page.getByLabel("Change project").selectOption("New rota");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/change=/);
  await expect(page.getByTestId("impact-moved")).toContainText("Shifts swapped in the app");
});
