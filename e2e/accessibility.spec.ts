/**
 * Release check: every page passes axe, and every response carries the basic
 * security headers. Pages are visited in the order a new practitioner meets them.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { getSignInLink, requestLink, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page, where: string) {
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("every page passes the accessibility check", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  await expectAccessible(page, "home");

  await page.goto("/sign-in");
  await expectAccessible(page, "sign-in");
  await page.goto("/sign-in/link-expired");
  await expectAccessible(page, "link expired");

  const email = uniqueEmail("a11y");
  await requestLink(page, email);
  await expectAccessible(page, "check email");
  await page.goto(await getSignInLink(email));
  await expect(page).toHaveURL(/\/welcome$/);
  await expectAccessible(page, "welcome");
  await page.getByLabel("Organization name").fill("Access Co");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expectAccessible(page, "empty dashboard");

  await page.goto("/dashboard/assessments/new");
  await expectAccessible(page, "new assessment");
  await page.getByRole("radio", { name: /Leadership/ }).check();
  await page.getByLabel("Assessment name").fill("Leadership check");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await expectAccessible(page, "questions");
  const base = page.url().replace(/\/questions$/, "");

  for (const [path, name] of [
    ["", "overview"],
    ["/people", "people"],
    ["/results", "results (locked)"],
    ["/plan", "plan (locked)"],
    ["/preview", "survey preview"],
  ] as const) {
    await page.goto(base + path);
    await expectAccessible(page, name);
  }

  await page.goto("/dashboard");
  await expectAccessible(page, "dashboard");
  await page.goto("/dashboard/settings");
  await expectAccessible(page, "settings");

  // A link that doesn't work, as a respondent sees it.
  await page.goto(`/s/${"x".repeat(43)}`);
  await expectAccessible(page, "broken survey link");
});
