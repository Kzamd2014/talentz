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

  // Where the browser won't copy, the codes are selected to copy by hand.
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await shown.getByRole("button", { name: "Copy all codes" }).click();
  await expect(shown.getByRole("status")).toContainText("Couldn't copy by itself");
  await expect(shown.getByLabel("Codes to copy")).toBeFocused();
  await expect(shown.getByLabel("Codes to copy")).toHaveValue(codes.join("\n"));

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
  await expect(p).toHaveURL(new RegExp(`/s/${codes[0]}#lang=en$`));
  await expect(p.getByRole("heading", { name: "Warehouse pulse" })).toBeVisible();
  const statements = p.locator("form fieldset");
  const total = await statements.count();
  for (let i = 0; i < total; i++) await statements.nth(i).getByText("Agree", { exact: true }).click();
  // Losing the connection keeps the answers on the page, and never saves a code's answers part way.
  await phone.setOffline(true);
  await p.getByRole("button", { name: "Send my answers" }).click();
  await expect(p.locator("#survey-error")).toContainText("still on this page");
  await expect(p.getByTestId("save-status")).toHaveText("");
  let calls = 0;
  p.on("request", (r) => {
    if (r.method() === "POST") calls++;
  });
  await phone.setOffline(false);
  await p.waitForTimeout(1500);
  expect(calls).toBe(0);
  await expect(p.getByTestId("save-status")).toHaveText("");
  await p.getByRole("button", { name: "Send my answers" }).click();
  await expect(p.getByTestId("survey-thanks")).toBeVisible();
  await p.goto(`/s/${codes[0]}`);
  await expect(p.getByText("You've already answered")).toBeVisible();
  // On a shared tablet, Back can bring a page back from memory. The last person's answers must not come with it.
  await p.goto(`/s/${codes[1]}`);
  await expect(p.getByRole("button", { name: "Send my answers" })).toBeEnabled();
  await statements.first().getByText("Agree", { exact: true }).click();
  await expect(p.getByTestId("answered-count")).toHaveText(/^1 of/);
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect(p.getByTestId("answered-count")).toHaveText(/^0 of/);
  await phone.close();

  // The practitioner sees how many codes were used, never which.
  await page.reload();
  await expect(page.getByTestId("code-counts")).toHaveText("3 codes, 1 used.");
  await expect(page.getByText(codes[0])).toHaveCount(0);

  // Asking first, changing your mind and confirming all keep the keyboard's place.
  const withdraw = page.getByRole("button", { name: "Withdraw unused codes" });
  await withdraw.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(withdraw).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(page.getByTestId("codes-withdrawn")).toHaveText("2 codes withdrawn.");
  await expect(page.getByTestId("codes-withdrawn")).toBeFocused();
  await expect(page.getByTestId("code-counts")).toHaveText("1 code, 1 used.");
});

test("print the code cards: ten to a page on A4 and Letter, each with a QR code, nothing else", async ({ page }) => {
  await signUp(page, uniqueEmail("code-sheet"), "Sheet Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Depot pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.getByRole("link", { name: "People and links" }).click();
  await expect(page).toHaveURL(/\/people$/);
  await page.getByLabel("How many codes").fill("12");
  await page.getByRole("button", { name: "Add codes" }).click();
  await expect(page.getByTestId("new-codes")).toContainText("12 new codes");
  await expect(page.getByRole("button", { name: "Print code cards" })).toBeVisible();
  const codes = await page.getByTestId("new-codes").getByRole("listitem").allTextContents();

  // On screen the sheet is hidden; printing shows it alone.
  await expect(page.getByTestId("code-sheet")).toBeHidden();
  await page.evaluate(() => document.body.classList.add("printing-codes"));
  await page.emulateMedia({ media: "print" });
  const sheet = page.getByTestId("code-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".code-card")).toHaveCount(12);
  await expect(sheet.locator(".code-card svg")).toHaveCount(12);
  for (const code of codes) await expect(sheet).toContainText(code);
  await expect(sheet.locator(".code-card").first()).toContainText("Depot pulse");
  await expect(sheet.locator(".code-card").first()).toContainText("Nobody can see which card you got.");
  await expect(sheet.locator(".code-card").first()).toContainText(/\/code/);
  await expect(page.getByRole("heading", { name: "Access codes" })).toBeHidden();
  for (const format of ["A4", "Letter"] as const) {
    const pdf = await page.pdf({ format, printBackground: true });
    const pages = pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? [];
    expect(pages, format).toHaveLength(2);
  }
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => document.body.classList.remove("printing-codes"));

  // A lost sheet: a new one replaces every unused code.
  await page.getByRole("button", { name: "Lost the sheet? Make a new one" }).click();
  await page.getByRole("button", { name: "Make a new sheet" }).click();
  await expect(page.getByRole("button", { name: "Lost the sheet? Make a new one" })).toBeVisible();
  await expect(async () => {
    const fresh = await page.getByTestId("new-codes").getByRole("listitem").allTextContents();
    expect(fresh).toHaveLength(12);
    expect(fresh.some((c) => codes.includes(c))).toBe(false);
  }).toPass();
  await expect(page.getByTestId("code-counts")).toHaveText("12 codes, 0 used.");
});
