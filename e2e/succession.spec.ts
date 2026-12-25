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

test("a practitioner keeps a succession plan with bench strength; the manager sees their team's role read-only", async ({ page, browser }) => {
  const owner = uniqueEmail("succ-owner");
  const manager = uniqueEmail("succ-manager");
  await signUp(page, owner, "Succession Co");
  const tag = Date.now().toString(36);
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [sales] = await sql`insert into team (org_id, name) values (${orgId}, 'Sales') returning id`;
    const [ops] = await sql`insert into team (org_id, name) values (${orgId}, 'Ops') returning id`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${sales.id})`;
    for (const [name, team] of [["Ana Diaz", sales.id], ["Ben Okafor", sales.id], ["Cy Park", ops.id]]) {
      const code = `P-${Math.floor(1000 + Math.random() * 8999)}`;
      await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, ${name}, ${`${name.split(" ")[0].toLowerCase()}-${tag}@succ.test`}, ${code}, ${team})`;
    }
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Succession" }).first().click();
  await expect(page.getByRole("heading", { name: "Succession", level: 1 })).toBeVisible();
  await expect(page.getByTestId("no-roles")).toBeVisible();
  await page.getByRole("button", { name: "Add the role" }).click();
  await expect(page.locator("#role-title")).toBeFocused();
  await expectAccessible(page);
  await page.locator("#role-title").fill("Head of Sales");
  await page.locator("#role-team").selectOption({ label: "Sales" });
  await page.locator("#role-holder").selectOption({ label: "Ana Diaz" });
  await page.getByRole("button", { name: "Add the role" }).click();

  await expect(page.getByRole("heading", { name: "Head of Sales", level: 1 })).toBeVisible();
  await expect(page.getByTestId("role-summary")).toContainText("Held by Ana Diaz · 0 ready now, 0 ready later");
  await page.locator("#successor-person").selectOption({ label: "Ben Okafor (Sales)" });
  await page.locator("#successor-readiness").selectOption("ready_now");
  await page.locator("#successor-note").fill("Private note on Ben");
  await page.getByRole("button", { name: "Add successor" }).click();
  await expect(page.getByTestId("successor-status")).toHaveText("Successor added.");
  await page.locator("#successor-person").selectOption({ label: "Cy Park (Ops)" });
  await page.locator("#successor-readiness").selectOption("three_plus_years");
  await page.getByRole("button", { name: "Add successor" }).click();
  await expect(page.getByTestId("role-summary")).toContainText("1 ready now, 1 ready later");
  await expectAccessible(page);

  await page.getByRole("link", { name: "Back to succession" }).click();
  await expect(page.getByTestId("roles-table")).toContainText("Head of Sales");
  // On a phone the team moves under the role, so the bench numbers show without scrolling.
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 740 });
  const rolesTable = page.getByTestId("roles-table");
  await expect(rolesTable.getByRole("columnheader", { name: "Team" })).toBeHidden();
  await expect(rolesTable.getByRole("columnheader", { name: "Ready later" })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize(desktop);
  await expect(page.getByTestId("succession-summary")).toContainText("1 key role. 0 with no one ready now");
  await expectAccessible(page);

  // What-if: worked out on the page, and nothing about the choice leaves it.
  await page.getByRole("link", { name: "Try a what-if" }).click();
  await expect(page.getByRole("heading", { name: "Succession what-ifs", level: 1 })).toBeVisible();
  // Load it afresh, so no earlier page is cached or hidden behind it.
  await page.reload();
  await expect(page.locator("#what-if-person")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const sent: string[] = [];
  page.on("request", (r) => sent.push(r.url()));
  await expect(async () => {
    await page.locator("#what-if-person").selectOption({ label: "Ben Okafor (Sales)" });
    await expect(page.locator("#what-if-move")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(page.getByTestId("what-if-summary")).toHaveText("If Ben Okafor left: 1 role would no longer have anyone ready now.");
  await expect(page.getByTestId("what-if-roles")).toContainText("Cy Park: ready in 3+ years");
  await expect(page.locator("body")).not.toContainText("Private note on Ben");
  await expectAccessible(page);
  await page.locator("#what-if-move").selectOption({ label: "They move into Head of Sales" });
  await expect(page.getByTestId("what-if-roles")).toContainText("Ana Diaz holds this role today");
  await page.locator("#what-if-person").selectOption({ label: "Ana Diaz (Sales)" });
  await expect(page.getByTestId("what-if-summary")).toHaveText("If Ana Diaz left: 1 key role would open.");
  await expect(page).toHaveURL(/\/dashboard\/succession\/what-if$/);
  expect(sent).toEqual([]);

  // The Sales manager sees the role, Ben by name, Cy only as a count, and no notes.
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.getByTestId("manager-roles").getByRole("link", { name: "Head of Sales" }).click();
  await expect(them.getByRole("heading", { name: "Head of Sales", level: 1 })).toBeVisible();
  await expect(them.getByTestId("manager-successors")).toContainText("Ben Okafor");
  await expect(them.getByTestId("manager-other-successors")).toContainText("1 more possible successor is outside your teams.");
  await expect(them.locator("body")).not.toContainText("ready later");
  await expect(them.locator("body")).not.toContainText("Cy Park");
  await expect(them.locator("body")).not.toContainText("Private note on Ben");
  await expectAccessible(them);
  await them.goto("/dashboard/succession/what-if");
  await expect(them).toHaveURL(/\/manager$/);
  await theirs.close();
});
