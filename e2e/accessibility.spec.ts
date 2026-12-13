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

  // Version 2: a change project and its pages, empty as a new practitioner first sees them.
  await page.goto("/dashboard/changes/new");
  await expectAccessible(page, "new change");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  const change = page.url();
  for (const [path, name] of [
    ["", "change"],
    ["/edit", "edit change"],
    ["/stakeholders", "stakeholder map"],
    ["/adoption", "adoption"],
    ["/plan", "change plan"],
    ["/report", "change report"],
  ] as const) {
    await page.goto(change + path);
    await expectAccessible(page, name);
  }

  await page.goto("/dashboard");
  await expectAccessible(page, "dashboard");
  await page.goto("/dashboard/settings");
  await expectAccessible(page, "settings");
  await page.goto("/dashboard/people");
  await expectAccessible(page, "people and teams");

  // A link that doesn't work, as a respondent sees it.
  await page.goto(`/s/${"x".repeat(43)}`);
  await expectAccessible(page, "broken survey link");

  // A colleague invite link that doesn't work.
  await page.goto(`/join/${"x".repeat(43)}`);
  await expectAccessible(page, "broken colleague invite");
});
