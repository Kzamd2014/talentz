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

test("a practitioner writes roles and joins them into a career path; managers can't open them", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const owner = uniqueEmail("roles-owner");
  const manager = uniqueEmail("roles-manager");
  await signUp(page, owner, "Roles Co");
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${crypto.randomUUID()}, '', ${manager}, true, ${orgId}, 'manager')`;
  } finally {
    await sql.end();
  }

  await page.getByRole("link", { name: "Roles and paths" }).click();
  await expect(page.getByTestId("no-role-profiles")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Add a role" }).click();

  // Saving an empty role points at the first thing to fix.
  await expect(page.locator("#role-title")).toBeEnabled();
  await page.getByRole("button", { name: "Add the role" }).click();
  await expect(page.locator("#role-title")).toBeFocused();
  await expect(page.locator("#comp-name-0-error")).toHaveText("Name the competency.");
  await expectAccessible(page);

  await page.locator("#role-title").fill("Team member");
  await page.locator("#role-family").fill("Operations");
  await page.locator("#comp-name-0").fill("Planning work");
  await page.locator("#comp-level-0").selectOption("2");
  await page.locator("#comp-looks-0").fill("Plans their own week.");
  await page.getByRole("button", { name: "Add a competency" }).click();
  await expect(page.locator("#comp-name-1")).toBeFocused();
  await page.getByRole("button", { name: "Add a competency" }).click();
  await page.locator("#comp-name-1").fill("Extra");
  await page.locator("#comp-level-1").selectOption("1");
  await page.getByRole("button", { name: "Add the role" }).click();
  await expect(page.locator("#comp-name-2")).toBeFocused();
  // Taking one out keeps the message on the other.
  await page.getByRole("button", { name: "Take out competency 2, Extra" }).click();
  await expect(page.locator("#comp-name-2")).toBeFocused();
  await expect(page.locator("#comp-name-2-error")).toHaveText("Name the competency.");
  await page.getByRole("button", { name: "Take out competency 2" }).click();
  await expect(page.locator("#comp-name-0")).toBeFocused();
  await expect(page.getByTestId("competency-row")).toHaveCount(1);
  await page.getByRole("button", { name: "Add the role" }).click();
  await expect(page.getByRole("heading", { name: "Team member", level: 1 })).toBeVisible();
  await expect(page.getByTestId("role-competencies")).toContainText("2, Building");

  // A second role from a copy.
  await page.getByRole("link", { name: "Copy to a new role" }).click();
  await expect(page.getByTestId("copied-from")).toContainText("Copied from Team member.");
  await page.locator("#role-title").fill("team MEMBER");
  await page.getByRole("button", { name: "Add the role" }).click();
  await expect(page.locator("#role-title-error")).toHaveText("Another role already has this title.");
  await page.locator("#role-title").fill("Team lead");
  await page.locator("#comp-level-0").selectOption("4");
  await page.getByRole("button", { name: "Add the role" }).click();
  await expect(page.getByRole("heading", { name: "Team lead", level: 1 })).toBeVisible();
  const leadUrl = page.url();

  // Team member can lead to Team lead.
  await page.goto("/dashboard/roles");
  await page.getByRole("link", { name: "Team member" }).click();
  await expect(page.getByRole("heading", { name: "Team member", level: 1 })).toBeVisible();
  await page.locator("#step-to").selectOption({ label: "Team lead (Operations)" });
  await page.getByRole("button", { name: "Add this next role" }).click();
  await expect(page.getByTestId("next-roles")).toContainText("Team lead");
  // That was the only other role: the message stays, with focus on it.
  await expect(page.getByTestId("step-status")).toHaveText("Next role added.");
  await expect(page.getByTestId("step-status")).toBeFocused();
  await expectAccessible(page);
  await page.getByTestId("next-roles").getByRole("link", { name: "Team lead", exact: true }).click();
  await expect(page.getByTestId("from-roles")).toHaveText("People can come here from Team member.");
  await page.goto("/dashboard/roles");
  await expect(page.getByTestId("role-card").filter({ hasText: "Can lead to Team lead." })).toBeVisible();
  await expectAccessible(page);

  // Managers are sent to their own home.
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  for (const url of ["/dashboard/roles", "/dashboard/roles/new", leadUrl, `${leadUrl}/edit`]) {
    await them.goto(url);
    await expect(them).toHaveURL(/\/manager$/);
  }
  await theirs.close();

  await page.goto(leadUrl);
  await page.getByRole("button", { name: "Delete this role" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page).toHaveURL(/\/dashboard\/roles$/);
  await expect(page.getByTestId("role-card")).toHaveCount(1);
});

test("two people editing one role can't overwrite each other, and the examples fill an empty list", async ({ page, context }) => {
  await signUp(page, uniqueEmail("roles-examples"), "Examples Co");
  await page.goto("/dashboard/roles");
  await page.getByRole("button", { name: "Add 7 example roles" }).click();
  await expect(page.getByTestId("role-card")).toHaveCount(7);
  await expect(page.locator("#families-heading")).toBeFocused();
  await page.getByRole("link", { name: "Quality lead", exact: true }).click();
  await page.getByRole("link", { name: "Edit the role" }).click();
  await expect(page.locator("#role-summary")).toBeEnabled();
  await expectAccessible(page);

  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.locator("#role-summary")).toBeEnabled();
  await second.locator("#role-summary").fill("Saved first");
  await second.getByRole("button", { name: "Save the role" }).click();
  await expect(second.getByText("Saved first")).toBeVisible();

  await page.locator("#role-summary").fill("Saved second");
  await page.getByRole("button", { name: "Save the role" }).click();
  await expect(page.getByTestId("role-status")).toContainText("Someone else changed this role");
  await expect(page.locator("#role-summary")).toHaveValue("Saved second");
});

test("a practitioner compares two roles and starts a development plan from the gap", async ({ page }) => {
  const owner = uniqueEmail("roles-compare");
  await signUp(page, owner, "Compare Co");
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    await sql`insert into person (org_id, name, email, code) values (${orgId}, 'Robin Vale', ${`robin-${Date.now()}@roles.test`}, 'P-1001')`;
  } finally {
    await sql.end();
  }
  await page.goto("/dashboard/roles/compare");
  await expect(page.getByTestId("compare-too-few")).toBeVisible();
  await page.goto("/dashboard/roles");
  await page.getByRole("button", { name: "Add 7 example roles" }).click();
  await page.getByRole("link", { name: "Compare two roles" }).click();
  await page.locator("#compare-from").selectOption({ label: "Operations team lead (Operations)" });
  await page.locator("#compare-to").selectOption({ label: "Operations team lead (Operations)" });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByTestId("compare-status")).toHaveText("Choose two different roles.");
  await expect(page.getByRole("button", { name: "Compare", exact: true })).toBeFocused();
  await page.locator("#compare-to").selectOption({ label: "Operations manager (Operations)" });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("heading", { name: "From Operations team lead to Operations manager" })).toBeVisible();
  await expect(page.getByTestId("compare-status")).toHaveText("Showing Operations team lead compared with Operations manager.");
  await expect(page.getByRole("button", { name: "Compare", exact: true })).toBeFocused();
  await expect(page.getByTestId("comparison-summary")).toContainText("Operations manager asks for a higher level in 7");
  await expect(page.getByRole("row", { name: /Looking after money/ })).toContainText("2 levels higher");
  await expectAccessible(page);

  await page.getByRole("link", { name: "Start a development plan" }).click();
  await expect(page.getByRole("heading", { name: "Development plan towards Operations manager", level: 1 })).toBeVisible();
  await expect(page.locator("#plan-person")).toBeEnabled();
  await page.getByRole("button", { name: "Start the plan" }).click();
  await expect(page.locator("#plan-person")).toBeFocused();
  await expect(page.locator("#goal-0-now-error")).toHaveText("Choose where they are now.");
  await expectAccessible(page);
  await page.locator("#plan-person").selectOption({ label: "Robin Vale" });
  for (const box of await page.getByRole("checkbox").all()) await box.uncheck();
  await page.getByRole("button", { name: "Start the plan" }).click();
  await expect(page.locator("#goal-0")).toBeFocused();
  await expect(page.locator("#goal-0")).toHaveAccessibleDescription(/Tick at least one competency/);
  await page.getByLabel("Looking after money", { exact: true }).check();
  await page.getByLabel("Where they are now in Looking after money").selectOption("3");
  await page.getByRole("button", { name: "Start the plan" }).click();
  await expect(page.getByText("That already meets 3, Confident.")).toBeVisible();
  await page.getByLabel("Where they are now in Looking after money").selectOption("1");
  await page.getByRole("button", { name: "Start the plan" }).click();
  await expect(page.getByRole("heading", { name: "Towards Operations manager: Robin Vale" })).toBeVisible();
  await expect(page.getByTestId("goal")).toHaveCount(1);
  await expect(page.getByTestId("goal")).toContainText("Now 1 · Aim 3");
  await expect(page.getByTestId("goal")).toContainText("Operations manager asks for level 3, Confident.");
});
