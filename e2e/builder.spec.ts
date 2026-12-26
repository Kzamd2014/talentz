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

  await page.getByRole("link", { name: "Back to Assessments" }).click();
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
  // Down to the last option. (Up from the first doesn't wrap round in Safari.)
  const options = await page.getByRole("radio").count();
  for (let i = 1; i < options; i++) await page.keyboard.press("ArrowDown");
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
  await expect(page.locator("main")).toBeFocused();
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

test("moving and removing keeps the keyboard's place, and the Save bar never covers it", async ({ page }) => {
  await signUp(page, uniqueEmail("builder-focus"), "Focus Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Leadership competencies/ }).check();
  await page.getByLabel("Assessment name").fill("Keeping place");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);

  const press = async (name: string) => {
    // Focus is put back in a timer; let it run first, or on a slow machine it lands after the next key.
    await page.evaluate(() => new Promise((done) => setTimeout(done)));
    await page.getByRole("button", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
  };
  const focused = (name: string, role: "button" | "textbox" = "button") =>
    expect(page.getByRole(role, { name, exact: true }).and(page.locator(":focus"))).toHaveCount(1);

  // At the top of its list "up" is switched off, so the place kept is the button beside it.
  await press("Move statement 2 in Setting direction up");
  await focused("Move statement 1 in Setting direction down");
  await expect(page.getByText("Statement 2 moved to 1 of 4.")).toBeAttached();
  await press("Move statement 1 in Setting direction down");
  await focused("Move statement 2 in Setting direction down");
  await press("Remove statement 4 in Setting direction");
  await focused("Statement 3", "textbox");
  await press("Move Building trust up");
  await focused("Move Building trust down");
  await press("Remove Building trust");
  await expect(page.locator(":focus")).toHaveValue("Setting direction");
  await press("Remove open question 1");
  await focused("Open question 1", "textbox");
  await press("Remove open question 1");
  await focused("Add open question");

  await page.setViewportSize({ width: 320, height: 568 });
  await page.locator("#assessment-name").focus();
  const covered: string[] = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const hit = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const bar = [...document.querySelectorAll<HTMLElement>("form button[type=submit]")].find((b) => b.offsetParent)!.parentElement!;
      if (bar.contains(el)) return null;
      return el.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1 ? el.getAttribute("aria-label") || el.id : null;
    });
    if (hit) covered.push(hit);
  }
  expect(covered).toEqual([]);
});
