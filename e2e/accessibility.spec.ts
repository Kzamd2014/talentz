/**
 * Release check: every page passes axe, and every response carries the basic
 * security headers. Pages are visited in the order a new practitioner meets them.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { getSignInLink, requestLink, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page, where: string, skip: string[] = []) {
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).disableRules(skip).analyze();
    expect(axe.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("every page passes the accessibility check", async ({ page }) => {
  // It visits every page in turn, so it needs longer than a single flow.
  test.setTimeout(120_000);
  const response = await page.goto("/");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  await expectAccessible(page, "home");

  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expectAccessible(page, "sign-in");
  await page.goto("/sign-in?error=access_denied");
  // Next adds its own empty role="alert" route announcer once the page hydrates, so name ours.
  await expect(page.getByRole("alert").filter({ hasText: "Sign-in was cancelled" })).toBeVisible();
  await expectAccessible(page, "sign-in after a cancelled Google or Microsoft sign-in");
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

  // Version 3 pages as a new practitioner first sees them, and a broken plan link.
  await page.goto("/dashboard/plans");
  await expectAccessible(page, "plans (empty)");
  await page.goto("/p/not-a-real-link");
  await expectAccessible(page, "plan link (bad)");

  // The phone menu: a modal panel that keeps focus inside and gives it back on Escape.
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/dashboard");
  const openMenu = page.getByRole("button", { name: "Open menu" });
  await openMenu.click();
  const menu = page.locator("#dashboard-sidebar");
  await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
  await expect(page.locator("main")).toHaveAttribute("inert");
  // The page behind is out of reach while the menu is open, so its main area and heading are too.
  await expectAccessible(page, "phone menu", ["landmark-one-main", "page-has-heading-one"]);
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press("Tab");
    expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(page.locator("main")).not.toHaveAttribute("inert");
  await expect(openMenu).toBeFocused();
  // Tapping beside the menu closes it too.
  await openMenu.click();
  await page.getByTestId("menu-backdrop").click({ position: { x: 350, y: 400 } });
  await expect(menu).toBeHidden();
  await expect(openMenu).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 720 });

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
    ["/affected", "who is affected"],
    ["/checks", "sponsor and risk"],
    ["/checks/sponsor", "sponsor check"],
    ["/checks/risk", "risk check"],
    ["/adoption", "adoption"],
    ["/comms", "messages and training"],
    ["/plan", "change plan"],
    ["/rehearsal", "rehearsal"],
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
  // Release 5 pages a new practitioner reaches from the menu.
  await page.goto("/dashboard/impact");
  await expectAccessible(page, "impact over time");
  await page.goto("/dashboard/feedback/fairness");
  await expectAccessible(page, "360 fairness check");
  // Release 6. Departments, the preview and the notices are checked in connections.spec.ts, with a stand-in directory.
  await page.goto("/dashboard/templates/import");
  await expectAccessible(page, "add templates from a file");
  await page.goto("/dashboard/settings/connections");
  await expect(page.locator("#connections-heading")).toBeVisible();
  await expectAccessible(page, "staff directory connection");

  // A link that doesn't work, as a respondent sees it.
  await page.goto(`/s/${"x".repeat(43)}`);
  await expectAccessible(page, "broken survey link");

  // A colleague invite link that doesn't work.
  await page.goto(`/join/${"x".repeat(43)}`);
  await expectAccessible(page, "broken colleague invite");

  // The access code page, as someone without email meets it, and a leader's impact link that doesn't work.
  await page.goto("/code");
  await expectAccessible(page, "access code");
  await page.goto(`/i/${"x".repeat(43)}`);
  await expectAccessible(page, "broken impact link");
});

test("keyboard focus shows in Windows high contrast", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  const unmarked: string[] = [];
  let checked = 0;
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const mark = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      return { name: el.textContent?.trim() || el.id || el.tagName, shown: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 1 };
    });
    if (!mark) continue;
    checked++;
    if (!mark.shown) unmarked.push(mark.name);
  }
  expect(checked).toBeGreaterThan(4);
  expect(unmarked).toEqual([]);
});
