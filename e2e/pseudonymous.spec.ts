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

test("an owner turns on pseudonymous mode: codes show everywhere, and one name can be revealed", async ({ page }) => {
  await signUp(page, uniqueEmail("pseudo"), "Pseudo Co");

  // Someone on the list, with a plan.
  await page.getByRole("link", { name: "People", exact: true }).click();
  await expect(page.getByRole("heading", { name: "People and teams" })).toBeVisible();
  await page.locator("#person-name").fill("Robin Vale");
  await page.locator("#person-email").fill("robin@pseudo.test");
  await page.locator("#person-jobTitle").fill("Analyst");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Robin Vale was added.");
  await page.getByRole("link", { name: "Edit Robin Vale" }).click();
  await expect(page.getByRole("heading", { name: "Edit Robin Vale" })).toBeVisible();
  await page.locator("#new-plan-title").fill("Growth plan");
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page.getByRole("heading", { name: "Growth plan: Robin Vale" })).toBeVisible();

  // Turn the mode on.
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("heading", { name: "Pseudonymous mode" })).toBeVisible();
  await page.getByRole("button", { name: "Turn on pseudonymous mode" }).click();
  await expect(page.getByTestId("pseudonymous-status")).toHaveText("Pseudonymous mode is on. People and stakeholders now show as codes.");
  await expect(page.getByTestId("pseudonymous-state")).toHaveText("Pseudonymous mode is on.");
  await expectAccessible(page);

  // The people list shows a code and no email.
  await page.goto("/dashboard/people");
  const table = page.getByTestId("people-table");
  await expect(table).toBeVisible();
  await expect(page.getByTestId("people-pseudonymous")).toBeVisible();
  await expect(table).not.toContainText("Robin");
  await expect(table).not.toContainText("robin@pseudo.test");
  const code = (await table.locator("tbody th").first().textContent())!.trim();
  expect(code).toMatch(/^P-\d{4}$/);
  await expectAccessible(page);

  // A search finds the code, and never confirms a name or email.
  for (const secret of ["Robin", "robin@pseudo.test"]) {
    for (const path of ["/dashboard/people", "/dashboard/plans"]) {
      await page.goto(`${path}?find=${encodeURIComponent(secret)}`);
      await expect(page.getByTestId("list-range")).toContainText(/^No (people|plans) found/);
    }
  }
  await page.goto(`/dashboard/people?find=${code}`);
  await expect(page.getByTestId("list-range")).toContainText("Showing 1 to 1 of 1");
  await expectAccessible(page);

  // The owner reveals the name, then hides it again.
  await table.getByRole("button", { name: `Reveal name behind ${code}` }).click();
  await expect(page.getByTestId("revealed-name")).toContainText("Robin Vale (robin@pseudo.test)");
  await expect(page.getByRole("button", { name: `Hide the name behind ${code}` })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("button", { name: `Hide the name behind ${code}` }).click();
  await expect(page.getByTestId("revealed-name")).toHaveCount(0);
  await expect(table.getByRole("button", { name: `Reveal name behind ${code}` })).toBeFocused();

  // The plans list and plan page show the code.
  await page.goto("/dashboard/plans");
  await expect(page.getByTestId("plans-table")).toContainText(code);
  await expect(page.getByTestId("plans-table")).not.toContainText("Robin");
  await page.getByRole("link", { name: `Growth plan for ${code}` }).click();
  await expect(page.getByRole("heading", { name: `Growth plan: ${code}` })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Robin");
  await expectAccessible(page);

  // Editing with the name left blank keeps it.
  await page.goto("/dashboard/people");
  await page.getByRole("link", { name: `Edit ${code}` }).click();
  await expect(page.getByRole("heading", { name: `Edit ${code}` })).toBeVisible();
  await expect(page.locator("#edit-name")).toHaveValue("");
  await expectAccessible(page);
  await page.locator("#edit-jobTitle").fill("Senior analyst");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("people-done")).toHaveText("Changes saved.");
  await expect(page.getByTestId("people-table")).toContainText("Senior analyst");

  // The activity record names the code, never the person.
  await page.goto("/dashboard/settings");
  const activity = page.getByRole("region", { name: "Activity" }).or(page.locator("section[aria-labelledby='activity-heading']"));
  await expect(activity).toContainText(`revealed the name behind ${code}`);
  await expect(activity).not.toContainText("Robin");

  // Off again: names show.
  await page.getByRole("button", { name: "Turn off pseudonymous mode" }).click();
  await expect(page.getByTestId("pseudonymous-state")).toHaveText("Pseudonymous mode is off.");
  await page.goto("/dashboard/people");
  await expect(page.getByTestId("people-table")).toContainText("Robin Vale");
});
