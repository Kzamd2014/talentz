import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("a new organization is told what to do next, from the first survey to the first change", async ({ page }) => {
  const tag = Date.now();
  await signUp(page, uniqueEmail("first-hour"), "First Hour Co");

  // Nothing to ask about yet, so Home doesn't offer it.
  await expect(page.getByTestId("first-steps")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ask in your own words" })).toHaveCount(0);

  // A finished report to look at before asking anyone, gone again in one press.
  await page.getByRole("button", { name: "See an example report" }).click();
  await expect(page).toHaveURL(/\/results$/);
  await expect(page.getByRole("heading", { level: 1, name: "Team pulse (sample)" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByTestId("start-here")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Remove the sample survey" }).click();
  await expect(page.getByTestId("first-steps")).toBeVisible();
  await expect(page.locator("#assessments-heading:visible")).toBeFocused();

  // The short pulse is chosen already.
  await page.getByRole("link", { name: "Start your first assessment" }).click();
  await expect(page.getByRole("radio", { name: /Engagement pulse/ })).toBeChecked();
  await page.getByLabel("Assessment name").fill("First pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");

  // Locked results point back to the next step.
  await page.goto(`${base}/results`);
  await page.getByRole("link", { name: "See what to do next" }).click();
  await expect(page.getByTestId("next-step")).toContainText("Add the people you want to ask");

  await page.goto(`${base}/questions`);
  await page.getByRole("link", { name: "Next: add people" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "People and links: First pulse" })).toBeVisible();
  await page.locator("#pasted").fill(["a", "b", "c", "d", "e"].map((n, i) => `${n}-${tag}@example.com, ${i < 2 ? "Sales" : "Ops"}`).join("\n"));
  await page.getByRole("button", { name: "Add people", exact: true }).click();
  await expect(page.getByRole("link", { name: "Next: open it for answers, then send the links" })).toBeVisible();
  await expect(page.getByTestId("groups-too-small")).toContainText("Ops (3), Sales (2)");
  await expectAccessible(page);

  await page.goto("/dashboard");
  await expect(page.getByTestId("home-next-step")).toHaveText("Next: Open it for answers");
  await expectAccessible(page);

  // A draft made by mistake can go, after a second press.
  await page.goto(base);
  await page.getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, delete the draft" }).click();
  await expect(page).toHaveURL(/\/dashboard\/assessments$/);
  await expect(page.getByTestId("first-steps")).toBeVisible();

  // A new change project says where to start, and readiness comes first in its survey.
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2037-01-10");
  await page.getByRole("button", { name: "Create change project" }).click();
  await expect(page.getByTestId("next-step")).toContainText("Start with who is affected");
  await expectAccessible(page);
  await page.getByRole("link", { name: "Ask people first" }).click();
  await expect(page.getByRole("radio", { name: /^Change readiness/ })).toBeChecked();
});

test("a team already on the People list is added to a survey without typing addresses", async ({ page }) => {
  const tag = Date.now();
  await signUp(page, uniqueEmail("from-list"), "List Co");
  await page.goto("/dashboard/people");
  await page.locator("#paste-people, textarea").first().fill(["ana", "ben"].map((n) => `${n}, ${n}-${tag}@example.com, Sales`).join("\n"));
  await page.getByRole("button", { name: "Add these people" }).click();
  await expect(page.getByTestId("team-table")).toContainText("Sales");

  await page.goto("/dashboard/assessments/new");
  await page.getByLabel("Assessment name").fill("Sales pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.getByRole("link", { name: "Next: add people" }).click();
  await page.getByLabel("Who to add").selectOption({ label: "Sales (2 people)" });
  await page.getByRole("button", { name: "Add from the list" }).click();
  await expect(page.getByTestId("from-list-summary")).toHaveText("Added 2 people.");
  // The choices stay as they were, ready for the next team.
  await expect(page.getByLabel("Who to add").locator("option:checked")).toHaveText("Sales (2 people)");
  await expect(page.getByRole("row", { name: new RegExp(`ana-${tag}@example.com Sales Not sent yet`) })).toBeVisible();
  await expectAccessible(page);
});
