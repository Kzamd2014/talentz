import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

test("buttons that go away once they have worked leave the keyboard somewhere useful", async ({ page }) => {
  await signUp(page, uniqueEmail("keep-place"), "Place Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Place pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]+)/)![1];

  await page.goto(`/dashboard/assessments/${id}/people`);
  const people = [1, 2, 3].map((n) => uniqueEmail(`place-${n}`)).sort();
  await page.getByRole("textbox", { name: /email/i }).first().fill(people.join("\n"));
  await page.getByRole("button", { name: /^Add/ }).first().click();
  const remove = page.getByRole("button", { name: /^Remove / });
  await expect(remove).toHaveCount(3);

  // Removing the middle person goes on to the next one, then back, then to the list's heading.
  await remove.nth(1).press("Enter");
  await expect(remove).toHaveCount(2);
  await expect(remove.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(remove).toHaveCount(1);
  await expect(remove.first()).toBeFocused();

  await page.getByRole("button", { name: "Open for answers" }).press("Enter");
  await expect(page.locator("#send-status")).toBeFocused();
  await page.getByRole("button", { name: "Email links to 1 person" }).press("Enter");
  await expect(page.getByTestId("send-summary")).toHaveText("Sent 1 invitation.");
  await expect(page.locator("#send-status")).toBeFocused();
  await expect(page.locator("#send-status")).toHaveText("Everyone on the list has been sent a link.");

  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByLabel(/^Close date/).fill("2099-12-31");
  await page.getByRole("button", { name: "Save close date" }).press("Enter");
  await expect(page.getByRole("button", { name: "Remove close date" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save close date" })).toBeFocused();
  await page.getByRole("button", { name: "Remove close date" }).press("Enter");
  await expect(page.getByLabel(/^Close date/)).toBeFocused();
});
