import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { getLinkFromEmail, getSignInLink, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

const JOIN_LINK = /https?:\/\/\S+\/join\/[A-Za-z0-9_-]{43}/;

test("an owner invites a colleague, who joins, shares the assessments, and loses access when removed", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const colleague = uniqueEmail("colleague");
  await signUp(page, owner, "Shared Co");

  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Team pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);

  await page.goto("/dashboard/settings");
  await expect(page.getByTestId("colleague-list")).toContainText(`${owner} (you)`);
  await page.getByLabel("Colleague's work email").fill(colleague);
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByTestId("colleague-status")).toContainText(`Invite sent to ${colleague}`);
  await expect(page.getByTestId("colleague-invites")).toContainText(colleague);
  await expectAccessible(page);

  // The colleague follows the emailed link in their own browser.
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await them.goto(await getLinkFromEmail(colleague, JOIN_LINK));
  await expect(them.getByRole("heading", { name: "Join Shared Co" })).toBeVisible();
  await expectAccessible(them);
  await them.getByRole("button", { name: "Join Shared Co" }).click();
  await expect(them.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await them.goto(await getSignInLink(colleague));
  await expect(them).toHaveURL(/\/dashboard$/);
  await expect(them.getByText("Team pulse")).toBeVisible();

  // A member sees colleagues but can't invite or change AI settings.
  await them.goto("/dashboard/settings");
  await expect(them.getByTestId("colleague-list")).toContainText(owner);
  await expect(them.getByLabel("Colleague's work email")).toHaveCount(0);
  await expect(them.getByTestId("member-ai-note")).toBeVisible();
  await expectAccessible(them);

  // The owner removes them; their next request goes to sign-in.
  await page.reload();
  await expect(page.getByRole("button", { name: `Make owner ${colleague}` })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: `Remove ${colleague}` }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("colleague-change-status")).toHaveText(`${colleague} was removed.`);
  await expect(page.getByTestId("colleague-list")).not.toContainText(colleague);
  await expect(page.getByRole("heading", { name: "Colleagues" })).toBeFocused();

  // The activity record says who did what, newest first.
  await page.reload();
  const activity = page.getByTestId("activity-table");
  const rows = activity.getByRole("row");
  const row = (n: number) => rows.nth(n).getByRole("cell");
  await expect(row(1).nth(0)).toHaveText("You");
  await expect(row(1).nth(1)).toHaveText(`removed ${colleague}`);
  await expect(row(2).nth(0)).toHaveText(colleague);
  await expect(row(2).nth(1)).toHaveText("joined the organization");
  await expect(row(3).nth(1)).toHaveText(`invited ${colleague}`);
  await expect(row(4).nth(1)).toHaveText("created Team pulse");
  await expectAccessible(page);
  await them.goto("/dashboard");
  await expect(them).toHaveURL(/\/sign-in$/);
  await theirs.close();
});

test("an owner invites a manager, who lands on the manager view and can't open the dashboard", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const manager = uniqueEmail("manager");
  await signUp(page, owner, "Managed Co");

  await page.goto("/dashboard/settings");
  // Keyboard order: email, then the role choice, then the button.
  await page.getByLabel("Colleague's work email").fill(manager);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: "Practitioner" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Manager" })).toBeChecked();
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByTestId("colleague-status")).toContainText(`Invite sent to ${manager} as a manager`);
  await expect(page.getByTestId("colleague-invites")).toContainText("Manager");

  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await them.goto(await getLinkFromEmail(manager, JOIN_LINK));
  await expect(them.getByText("You've been invited as a manager")).toBeVisible();
  await them.getByRole("button", { name: "Join Managed Co" }).click();
  await expect(them.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await expect(them.getByRole("heading", { name: "Your teams" })).toBeVisible();
  await expect(them.getByTestId("manager-no-teams")).toBeVisible();
  await expectAccessible(them);

  // Every dashboard page sends a manager back to their own view.
  for (const path of ["/dashboard", "/dashboard/settings", "/dashboard/assessments/new", "/dashboard/changes/new"]) {
    await them.goto(path);
    await expect(them).toHaveURL(/\/manager$/);
  }

  // The owner sees them as a manager, who can be removed but not made an owner.
  await page.reload();
  const row = page.getByTestId("colleague-list").getByRole("listitem").filter({ hasText: manager });
  await expect(row).toContainText("Manager");
  await expect(page.getByRole("button", { name: `Make owner ${manager}` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Remove ${manager}` })).toBeVisible();

  // And an owner going to the manager view is sent to the dashboard.
  await page.goto("/manager");
  await expect(page).toHaveURL(/\/dashboard$/);
  await theirs.close();
});

test("a used or made-up invite link says so plainly", async ({ page }) => {
  await page.goto(`/join/${"a".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "This invite link doesn't work" })).toBeVisible();
  await expectAccessible(page);
});
