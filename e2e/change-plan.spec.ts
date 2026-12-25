import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("draft, edit and save a change plan with no AI key", async ({ page }) => {
  await signUp(page, uniqueEmail("change-plan"), "Plan Co");
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByLabel("Go-live date (optional)").fill("2027-03-01");
  await page.getByRole("button", { name: "Create change" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  const changeUrl = page.url();

  // Someone to win over, and a measure behind target.
  await page.goto(`${changeUrl}/stakeholders`);
  await page.locator("#stakeholder-name").fill("Sales director");
  await page.locator("#stakeholder-influence").selectOption("5");
  await page.locator("#stakeholder-support").selectOption("2");
  await page.getByRole("button", { name: "Add to the map" }).click();
  await expect(page.getByTestId("stakeholder-status")).toHaveText("Sales director was added to the map.");
  await page.goto(`${changeUrl}/adoption`);
  await page.locator("#measure-name").fill("Teams on the rota");
  await page.locator("#measure-unit").fill("%");
  await page.locator("#measure-target").fill("80");
  await page.getByRole("button", { name: "Add measure" }).click();
  await expect(page.getByTestId("measure-status")).toHaveText("Teams on the rota was added.");
  await page.getByLabel("Date for Teams on the rota").fill("2027-01-31");
  await page.getByLabel("Value for Teams on the rota", { exact: true }).fill("30");
  await page.getByRole("button", { name: "Add value to Teams on the rota" }).click();
  await expect(page.getByTestId("values-table")).toContainText("30%");

  await page.goto(changeUrl);
  await page.getByRole("link", { name: "Change plan" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change plan: New rota");
  await expect(page.getByTestId("change-plan-source")).toContainText("no readiness round has 5 or more responses yet");
  await expect(page.getByRole("button", { name: "Draft with AI" })).toHaveCount(0);
  const prepare = page.getByTestId("stage-prepare");
  const launch = page.getByTestId("stage-launch");
  const sustain = page.getByTestId("stage-sustain");
  await expect(prepare.getByLabel("Action", { exact: true })).toHaveValue("Win support from Sales director");
  await expect(launch.getByLabel("Action", { exact: true })).toHaveValue("Brief managers before their teams");
  await expect(launch.getByLabel("Due date (optional)")).toHaveValue("2027-02-28");
  await expect(sustain.getByLabel("Action", { exact: true }).first()).toHaveValue("Lift teams on the rota");
  await expectAccessible(page);

  // Move an action to another stage with the keyboard; focus stays on its stage menu.
  const stage = launch.getByLabel("Stage", { exact: true });
  await stage.focus();
  await stage.selectOption("prepare");
  await expect(prepare.getByTestId("change-plan-item")).toHaveCount(2);
  await expect(page.getByLabel("Stage", { exact: true }).nth(1)).toBeFocused();
  await expect(page.getByTestId("change-plan-status")).toHaveText("Moved. It is now Prepare action 2 of 2.");

  // Moving to the top keeps focus on a button that still works.
  await prepare.getByRole("button", { name: "Move up: Brief managers before their teams" }).click();
  await expect(prepare.getByRole("button", { name: "Move down: Brief managers before their teams" })).toBeFocused();

  // Add one to Sustain and save.
  await page.getByRole("button", { name: "Add an action to Sustain" }).click();
  await expect(sustain.getByLabel("Action", { exact: true }).last()).toBeFocused();
  await page.keyboard.type("Celebrate the first month");
  await sustain.getByLabel("Status").last().selectOption("in_progress");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("change-plan-status")).toContainText("Plan saved.");
  await page.reload();
  await expect(page.getByTestId("change-plan-source")).toHaveText("Your saved plan.");
  await expect(sustain.getByLabel("Action", { exact: true }).last()).toHaveValue("Celebrate the first month");
  await expect(sustain.getByLabel("Status").last()).toHaveValue("in_progress");
  await expect(launch.getByTestId("change-plan-item")).toHaveCount(0);

  // The file for another tool leaves out the action about someone on the map.
  await expect(page.getByTestId("tasks-left-out")).toContainText("1 action is left out");
  for (const name of ["Asana", "Jira"]) await page.getByText(`How to import into ${name}`).click();
  await expectAccessible(page);
  const file = await (await page.request.get((await page.getByRole("link", { name: "Download for Jira" }).getAttribute("href"))!)).text();
  expect(file).toContain('"Celebrate the first month"');
  expect(file).not.toContain("Sales director");

  // A blank action is refused, and its field is marked and focused.
  await page.getByRole("button", { name: "Add an action to Launch" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("change-plan-status")).toHaveText("Launch action 1 needs a title.");
  const blank = launch.getByLabel("Action", { exact: true });
  await expect(blank).toBeFocused();
  await expect(blank).toHaveAttribute("aria-invalid", "true");
  await expectAccessible(page);

  // Removing it moves focus to that stage's Add button.
  await launch.getByRole("button", { name: "Remove: Launch action 1" }).click();
  await expect(page.getByRole("button", { name: "Add an action to Launch" })).toBeFocused();
  await expect(page.getByTestId("change-plan-status")).toHaveText("Launch action 1 removed.");

  // Start over asks first, and focus follows the question.
  await page.getByRole("button", { name: "Start over from a fresh draft" }).click();
  await expect(page.getByRole("button", { name: "Keep my plan" })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Keep my plan" }).click();
  await expect(page.getByRole("button", { name: "Start over from a fresh draft" })).toBeFocused();
  await page.getByRole("button", { name: "Start over from a fresh draft" }).click();
  await page.getByRole("button", { name: "Delete and start over" }).click();
  await expect(page.getByTestId("change-plan-source")).toContainText("A draft built from");
  await expect(launch.getByLabel("Action", { exact: true })).toHaveValue("Brief managers before their teams");
});
