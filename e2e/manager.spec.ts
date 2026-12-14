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

const SECRET = "The night shift is stretched and the workload is too heavy.";

test("a manager sees their own teams' results above the floor, never comments or smaller teams", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const manager = uniqueEmail("manager");
  await signUp(page, owner, "Manager Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Winter pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");

  // Answers: Sales 6, Ops 3, 10 with no group. A manager with the Sales and Ops teams.
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (const [tag, n, rating] of [["Sales", 6, 4], ["Ops", 3, 1], [null, 10, 3]] as const) {
      for (let k = 0; k < n; k++) {
        const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, ${tag}, current_date) returning id`;
        for (const i of items) {
          if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
          else await sql`insert into answer (response_id, item_id, comment) values (${r.id}, ${i.id}, ${SECRET})`;
        }
      }
    }
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    for (const [name, tag] of [["Sales team", "sales"], ["Ops team", "ops"]]) {
      const [t] = await sql`insert into team (org_id, name, group_tags) values (${orgId}, ${name}, ${[tag]}) returning id`;
      await sql`insert into manager_team (user_id, team_id) values (${userId}, ${t.id})`;
    }
  } finally {
    await sql.end();
  }

  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await expect(them.getByTestId("manager-teams")).toContainText("Ops team");
  await expect(them.getByTestId("manager-teams")).toContainText("Sales team");
  // Nothing while the survey is still open.
  await expect(them.getByTestId("manager-surveys")).toHaveCount(0);
  await them.goto(`/manager/results/${id}`);
  await expect(them.getByTestId("results-not-enough")).toBeVisible();
  await expect(them.locator("main")).not.toContainText("4.00");
  await expectAccessible(them);

  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed");

  await them.goto("/manager");
  await expect(them.getByTestId("manager-surveys")).toBeVisible();
  await expectAccessible(them);

  await them.getByTestId("manager-surveys").getByRole("link", { name: /Winter pulse/ }).click();
  await expect(them).toHaveURL(new RegExp(`/manager/results/${id}$`));
  await expect(them.getByRole("heading", { level: 1, name: "Winter pulse" })).toBeVisible();
  const sales = them.getByTestId("team-result").filter({ has: them.getByRole("heading", { name: "Sales team" }) });
  const ops = them.getByTestId("team-result").filter({ has: them.getByRole("heading", { name: "Ops team" }) });
  await expect(sales.getByTestId("team-overall")).toContainText("4.00");
  await expect(sales.getByTestId("team-themes")).toContainText("Workload and time");
  await expect(sales.getByRole("cell", { name: /below|above|On target|No target/ }).first()).toBeVisible();
  await expect(ops.getByTestId("team-not-enough")).toHaveText("Not enough responses yet.");
  await expect(them.locator("main")).not.toContainText("night shift");
  await expect(them.locator("main")).not.toContainText("1.00");
  await expectAccessible(them);

  // Back to the list, by keyboard-reachable link.
  await them.getByRole("link", { name: "Your teams" }).click();
  await expect(them).toHaveURL(/\/manager$/);
  await theirs.close();
});
