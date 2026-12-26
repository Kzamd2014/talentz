import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

test("leaving the question builder with unsaved edits asks first, and only then", async ({ page }) => {
  await signUp(page, uniqueEmail("unsaved"), "Unsaved Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);

  const asked: string[] = [];
  let leave = false;
  page.on("dialog", async (dialog) => {
    asked.push(`${dialog.type()}: ${dialog.message()}`);
    await (leave ? dialog.accept() : dialog.dismiss());
  });
  const people = page.getByRole("link", { name: "People and links" });

  // Say no: still here, with the edit.
  const statement = page.getByRole("textbox", { name: "Statement 1" }).first();
  await statement.fill("Edited but not saved.");
  await people.click();
  await expect.poll(() => asked).toEqual(["confirm: Your changes on this page aren't saved. Leave without saving?"]);
  await expect(page).toHaveURL(/\/questions$/);
  await expect(statement).toHaveValue("Edited but not saved.");

  // Closing the tab asks too.
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toMatch(/^beforeunload/);

  // Say yes: gone. Back again, save, and nothing asks.
  leave = true;
  await people.click();
  await expect(page).toHaveURL(/\/people$/);
  expect(asked).toHaveLength(3);
  await page.goto(page.url().replace("/people", "/questions"));
  await statement.fill("Edited and saved.");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await people.click();
  await expect(page).toHaveURL(/\/people$/);
  expect(asked).toHaveLength(3);
});
