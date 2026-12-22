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

test("the 360 fairness check explains its rule, shows nothing to compare without finished 360s, and managers can't open it", async ({ page, browser }) => {
  const owner = uniqueEmail("fair360");
  const manager = uniqueEmail("fair360-manager");
  await signUp(page, owner, "Fair 360 Co");
  let cohortId = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${crypto.randomUUID()}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [c] = await sql`insert into cohort (org_id, name) values (${orgId}, 'Leaders program') returning id`;
    cohortId = c.id;
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard/feedback");
  await page.getByRole("link", { name: "Fairness check" }).click();
  await expect(page.getByRole("heading", { name: "360 fairness check: whole organization", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "How flags work" })).toContainText('We show "Worth a look" only when the gap is at least 0.5');
  await expect(page.getByTestId("fairness-360-summary")).toContainText("0 people have a finished 360 with a report");
  await expect(page.getByTestId("fairness-360-empty")).toBeVisible();
  await expectAccessible(page);

  await page.goto(`/dashboard/feedback/cohorts/${cohortId}`);
  await page.getByRole("link", { name: "Fairness check for this cohort" }).click();
  await expect(page.getByRole("heading", { name: "360 fairness check: Leaders program", level: 1 })).toBeVisible();
  await expectAccessible(page);

  await page.goto("/dashboard/settings");
  await expect(page.locator("main")).toContainText("looked at the 360 fairness check for");

  const them = await (await browser.newContext()).newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.goto("/dashboard/feedback/fairness");
  await expect(them).not.toHaveURL(/fairness/);
});
