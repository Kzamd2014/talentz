import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getSignInLink, requestLink, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("a practitioner builds a talent pool and sees when it stops being thin; managers can't open it", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const owner = uniqueEmail("pool-owner");
  const manager = uniqueEmail("pool-manager");
  await signUp(page, owner, "Pools Co");
  const tag = Date.now().toString(36);
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [sales] = await sql`insert into team (org_id, name) values (${orgId}, 'Sales') returning id`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${sales.id})`;
    for (const [n, name] of ["Ana Diaz", "Ben Okafor"].entries()) {
      const [p] = await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, ${name}, ${`${n}-${tag}@pools.test`}, ${`P-${1000 + n}`}, ${sales.id}) returning id`;
      if (n) continue;
      const [plan] = await sql`insert into dev_plan (org_id, person_id, title) values (${orgId}, ${p.id}, 'Growing as a lead') returning id`;
      const [goal] = await sql`insert into dev_goal (plan_id, competency, current_level, target_level) values (${plan.id}, 'Leading', 2, 3) returning id`;
      await sql`insert into dev_action (goal_id, text, kind, due_on) values (${goal.id}, 'Run the weekly meeting', 'on_the_job', '2026-01-05')`;
    }
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard/succession");
  await page.getByRole("link", { name: "Open talent pools" }).click();
  await expect(page.getByRole("heading", { name: "Talent pools", level: 1 })).toBeVisible();
  await expect(page.getByTestId("no-pools")).toBeVisible();
  await page.getByRole("button", { name: "Add the pool" }).click();
  await expect(page.locator("#pool-name")).toBeFocused();
  await expectAccessible(page);
  await page.locator("#pool-name").fill("Future team leads");
  await page.locator("#pool-aim").fill("1");
  await page.getByRole("button", { name: "Add the pool" }).click();

  await expect(page.getByRole("heading", { name: "Future team leads", level: 1 })).toBeVisible();
  await expect(page.getByTestId("pool-cover")).toHaveText("Thin. No one is in this pool yet. The aim is 1 ready now.");
  await page.locator("#member-person").selectOption({ label: "Ana Diaz (Sales)" });
  await page.locator("#member-readiness").selectOption("one_to_two_years");
  await page.locator("#member-note").fill("Private note on Ana");
  await page.getByRole("button", { name: "Add to the pool" }).click();
  await expect(page.getByTestId("member-status")).toHaveText("Added to the pool.");
  await expect(page.getByTestId("pool-cover")).toHaveText("Thin. No one ready now, 1 short of the aim of 1. 1 more is ready in 1-2 years.");
  await expect(page.getByTestId("pool-members")).toContainText("0 of 1 actions done, 1 overdue.");
  await expect(page.getByRole("list", { name: "Next actions for Ana Diaz" })).toContainText("Run the weekly meeting");
  await page.locator("#member-person").selectOption({ label: "Ben Okafor (Sales)" });
  await page.locator("#member-readiness").selectOption("three_plus_years");
  await page.getByRole("button", { name: "Add to the pool" }).click();
  await expect(page.getByTestId("pool-members")).toContainText("No open development plan.");
  await expectAccessible(page);

  // Ana becomes ready: the pool meets its aim.
  await page.getByLabel("Readiness for Ana Diaz").selectOption("ready_now");
  await page.getByRole("button", { name: "Save Ana Diaz" }).click();
  await expect(page.getByTestId("pool-cover")).toHaveText("Meets the aim. 1 ready now, which meets the aim of 1.");
  const poolUrl = page.url();

  await page.getByRole("button", { name: "Remove Ben Okafor" }).click();
  await page.getByRole("button", { name: "Remove them" }).click();
  await expect(page.locator("#people-heading")).toBeFocused();
  await expect(page.getByTestId("plan-live")).toHaveText("Ben Okafor removed.");
  await expect(page.getByTestId("pool-members")).not.toContainText("Ben Okafor");

  await page.getByRole("link", { name: "Back to talent pools" }).click();
  await expect(page.getByTestId("pools-summary")).toContainText("1 pool, 0 thin.");
  await expect(page.getByTestId("pools")).toContainText("0 of 1 actions done, 1 overdue. Everyone has an open development plan.");
  await expectAccessible(page);

  // Ana's manager gets nothing: no link, and both pages send them back to their own home.
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await expect(them.locator("body")).not.toContainText("Future team leads");
  for (const url of ["/dashboard/succession/pools", poolUrl]) {
    await them.goto(url);
    await expect(them).toHaveURL(/\/manager$/);
    await expect(them.locator("body")).not.toContainText("Private note on Ana");
  }
  await theirs.close();
});
