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
  await page.locator("#comp-name-1").fill("Extra");
  await page.getByRole("button", { name: "Take out competency 2, Extra" }).click();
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
  await expectAccessible(page);
  await page.getByTestId("next-roles").getByRole("link", { name: "Team lead" }).click();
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
