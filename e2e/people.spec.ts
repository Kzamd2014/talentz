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

test("a practitioner adds teams and people, pastes a list, edits, removes, and assigns a manager", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const manager = uniqueEmail("manager");
  await signUp(page, owner, "People Co");

  await page.getByRole("link", { name: "People", exact: true }).click();
  await expect(page.getByRole("heading", { name: "People and teams" })).toBeVisible();
  await expect(page.getByTestId("no-teams")).toBeVisible();
  await expectAccessible(page);

  // A team, then one that reuses a survey group, which is refused.
  await page.locator("#team-name").fill("Sales");
  await page.locator("#team-groupTags").fill("Sales East, Sales West");
  await page.getByRole("button", { name: "Add team" }).click();
  await expect(page.getByTestId("team-status")).toHaveText("Sales was added.");
  await expect(page.getByTestId("team-table")).toContainText("Sales East, Sales West");
  await page.locator("#team-name").fill("East");
  await page.locator("#team-groupTags").fill("sales east");
  await page.getByRole("button", { name: "Add team" }).click();
  await expect(page.getByText('The survey group "sales east" already belongs to Sales')).toBeVisible();
  await expect(page.locator("#team-groupTags")).toBeFocused();

  // An empty add says what to fix, on the field.
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.locator("#person-name")).toBeFocused();
  await expect(page.getByText("Enter their name.")).toBeVisible();
  await expectAccessible(page);

  // One person by hand.
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill("kim@people.test");
  await page.locator("#person-team").selectOption({ label: "Sales" });
  await page.locator("#person-jobTitle").fill("Account lead");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");

  // Many, pasted: a known email updates, a new team is added, a bad line is reported.
  await page.getByLabel("Paste from a spreadsheet").fill("Kim Lee, kim@people.test, Sales, Sales lead\nPat Ng, pat@people.test, Ops\nno email here");
  await page.getByRole("button", { name: "Add these people" }).click();
  await expect(page.getByTestId("paste-status")).toHaveText("1 person added, 1 updated, new team: Ops. 1 line was skipped; see below.");
  await expect(page.getByTestId("paste-problems")).toContainText("Line 3: needs a valid work email address");
  await expect(page.getByTestId("paste-status")).toBeFocused();
  const table = page.getByTestId("people-table");
  await expect(table).toContainText("Sales lead");
  await expect(table).toContainText("Pat Ng");
  await expectAccessible(page);

  // Edit Pat, then remove them.
  await page.getByRole("link", { name: "Edit Pat Ng" }).click();
  await expect(page.getByRole("heading", { name: "Edit Pat Ng" })).toBeVisible();
  await expectAccessible(page);
  await page.locator("#edit-jobTitle").fill("Analyst");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("people-done")).toHaveText("Changes saved.");
  await expect(page.getByTestId("people-done")).toBeFocused();
  await expect(page.getByTestId("people-table")).toContainText("Analyst");
  await page.getByRole("link", { name: "Edit Pat Ng" }).click();
  await expect(page.getByRole("heading", { name: "Edit Pat Ng" })).toBeVisible();
  await page.getByRole("button", { name: "Remove from the list" }).click();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, remove them" }).click();
  await expect(page.getByTestId("people-done")).toHaveText("Removed from the list.");
  await expect(page.getByTestId("people-table")).not.toContainText("Pat Ng");

  // Invite a manager, then give them the Sales team.
  await page.goto("/dashboard/settings");
  await page.getByLabel("Colleague's work email").fill(manager);
  await page.getByRole("radio", { name: "Manager" }).check();
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByTestId("colleague-status")).toContainText("as a manager");
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await them.goto(await getLinkFromEmail(manager, /https?:\/\/\S+\/join\/[A-Za-z0-9_-]{43}/));
  await them.getByRole("button", { name: "Join People Co" }).click();
  await expect(them.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  // Managers can't open the people list.
  await them.goto("/dashboard/people");
  await expect(them).toHaveURL(/\/manager$/);
  await theirs.close();

  await page.goto("/dashboard/people");
  await page.getByRole("link", { name: "Edit Sales" }).click();
  await expect(page.getByRole("heading", { name: "Edit Sales" })).toBeVisible();
  await page.getByRole("checkbox", { name: manager }).check();
  await page.getByRole("button", { name: "Save managers" }).click();
  await expect(page.getByTestId("managers-status")).toHaveText("Managers saved.");
  await expectAccessible(page);
  await page.goto("/dashboard/people");
  await expect(page.getByTestId("team-table").getByRole("row", { name: /Sales/ })).toContainText(manager);
});
