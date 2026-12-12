import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

test("create an assessment from the leadership template, edit it and save", async ({ page }) => {
  await signUp(page, uniqueEmail("builder"), "Builder Co");

  await page.getByRole("link", { name: "New assessment" }).click();
  await page.getByRole("radio", { name: /Leadership competencies/ }).check();
  await page.getByLabel("Assessment name").fill("Leadership check, spring");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/dashboard\/assessments\/[0-9a-f-]+\/questions$/);

  const names = page.locator('input[id^="c-"][id$="-name"]');
  await expect(names).toHaveCount(6);
  await expect(names.first()).toHaveValue("Setting direction");

  // Rename a section, change its target, switch off "Don't know", reorder,
  // remove a statement, and add a statement and an open question.
  await names.first().fill("Direction");
  await page.getByLabel("Target (1 to 5)").first().selectOption("4.5");
  await page.getByRole("checkbox", { name: /statement 1 in Direction/ }).uncheck();
  await page.getByRole("button", { name: "Move Building trust up" }).click();
  await page.getByRole("button", { name: "Remove statement 4 in Direction" }).click();
  await page.getByRole("button", { name: "Add statement to Direction" }).click();
  await page.locator(':focus').fill("Leaders here share the plan early.");
  await page.getByRole("button", { name: "Add open question" }).click();
  await page.locator(":focus").fill("What would you change first?");

  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();

  await page.reload();
  await expect(names.nth(0)).toHaveValue("Building trust");
  await expect(names.nth(1)).toHaveValue("Direction");
  await expect(page.getByLabel("Target (1 to 5)").nth(1)).toHaveValue("4.5");
  await expect(page.getByRole("checkbox", { name: /statement 1 in Direction/ })).not.toBeChecked();
  await expect(page.getByRole("textbox", { name: "Statement 4" }).nth(1)).toHaveValue(
    "Leaders here share the plan early.",
  );
  await expect(page.getByRole("textbox", { name: "Open question 3" })).toHaveValue("What would you change first?");

  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("link", { name: "Leadership check, spring" })).toBeVisible();
});

test("problems are explained when saving", async ({ page }) => {
  await signUp(page, uniqueEmail("builder-errors"), "Errors Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Pulse");
  await page.getByRole("button", { name: "Create draft" }).click();

  await page.getByRole("textbox", { name: "Statement 1" }).first().fill("");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText('Statement 1 in "Clarity" is empty.')).toBeVisible();
});

test("the builder works with the keyboard alone", async ({ page }) => {
  await signUp(page, uniqueEmail("keyboard"), "Keys Co");
  await page.goto("/dashboard/assessments/new");

  // Choose "Start blank" with arrow keys, name it and submit with Enter.
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("ArrowUp"); // wraps round to the last option
  await expect(page.getByRole("radio", { name: /Start blank/ })).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Keyboard only");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard\/assessments\/[0-9a-f-]+\/questions$/);

  // Tab to "Add competency or theme" and press Enter.
  const tabTo = async (name: string) => {
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(
        () =>
          document.activeElement?.getAttribute("aria-label") ||
          document.activeElement?.textContent?.replace(/\s+/g, " ").trim().slice(0, 40) ||
          document.activeElement?.tagName,
      );
      seen.push(String(label));
      if (label === name) return;
    }
    throw new Error(`Could not reach "${name}" with Tab. Reached: ${seen.join(" | ")}`);
  };
  await expect(page.locator("#assessment-name")).toHaveValue("Keyboard only");
  await tabTo("Add competency or theme");
  await page.keyboard.press("Enter");

  // Focus moves to the new section's name.
  await page.keyboard.type("Teamwork");
  await page.keyboard.press("Tab"); // target
  await page.keyboard.press("Tab"); // remove section
  await page.keyboard.press("Tab"); // description
  await page.keyboard.press("Tab"); // statement 1
  await page.keyboard.type("We help each other.");
  await tabTo("Save draft");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Draft saved")).toBeVisible();

  await page.reload();
  await expect(page.locator('input[id^="c-"][id$="-name"]')).toHaveValue("Teamwork");
  await expect(page.getByRole("textbox", { name: "Statement 1" })).toHaveValue("We help each other.");
});
