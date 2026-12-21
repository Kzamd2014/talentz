import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

test("make access codes, answer with one on a phone, and see counts only", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("codes"), "Code Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Warehouse pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.getByRole("link", { name: "People and links" }).click();
  await expect(page).toHaveURL(/\/people$/);
  await page.getByRole("button", { name: "Open for answers" }).click();

  await expect(page.getByTestId("code-counts")).toHaveText("No codes yet.");
  await page.getByLabel("How many codes").fill("3");
  await page.getByLabel("Group (optional)").fill("Night shift");
  await page.getByRole("button", { name: "Add codes" }).click();
  const shown = page.getByTestId("new-codes");
  await expect(shown).toContainText("3 new codes");
  const codes = await shown.getByRole("listitem").allTextContents();
  expect(codes).toHaveLength(3);
  for (const c of codes) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
  await expect(page.getByTestId("code-counts")).toHaveText("3 codes, 0 used.");

  // A person without email answers on a phone, typing the code loosely.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await phone.newPage();
  await p.goto("/code");
  await expect(p.getByRole("heading", { name: "Enter your code" })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page: p }).analyze();
    expect(axe.violations).toEqual([]);
  }).toPass();
  await p.getByLabel("Your code").fill("ABCDE-FGHJK");
  await p.getByRole("button", { name: "Start" }).click();
  await expect(p.getByTestId("code-error")).toContainText("doesn't work");
  await p.getByLabel("Your code").fill(codes[0].replace("-", " ").toLowerCase());
  await p.getByRole("button", { name: "Start" }).click();
  await expect(p).toHaveURL(new RegExp(`/s/${codes[0]}$`));
  await expect(p.getByRole("heading", { name: "Warehouse pulse" })).toBeVisible();
  const statements = p.locator("form fieldset");
  const total = await statements.count();
  for (let i = 0; i < total; i++) await statements.nth(i).getByText("Agree", { exact: true }).click();
  await p.getByRole("button", { name: "Send my answers" }).click();
  await expect(p.getByTestId("survey-thanks")).toBeVisible();
  await p.goto(`/s/${codes[0]}`);
  await expect(p.getByText("You've already answered")).toBeVisible();
  await phone.close();

  // The practitioner sees how many codes were used, never which.
  await page.reload();
  await expect(page.getByTestId("code-counts")).toHaveText("3 codes, 1 used.");
  await expect(page.getByText(codes[0])).toHaveCount(0);

  await page.getByRole("button", { name: "Withdraw unused codes" }).click();
  await page.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(page.getByTestId("codes-withdrawn")).toHaveText("2 codes withdrawn.");
  await expect(page.getByTestId("code-counts")).toHaveText("1 code, 1 used.");
});
