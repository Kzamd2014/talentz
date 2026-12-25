import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("anyone can search the guides and read one, without an account", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Help", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("searchbox", { name: "Search the guides" }).fill("send a reminder");
  await expect(page.getByTestId("help-search-status")).toContainText("for “send a reminder”");
  await expectAccessible(page);
  await page.getByTestId("help-results").getByRole("link", { name: "Invite people and send reminders", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Invite people and send reminders" })).toBeVisible();
  await expectAccessible(page);

  // On a phone, nothing sticks out sideways.
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await fitsWidth(page)).toBe(true);
  await expectAccessible(page);
  // After jumping to a part of the guide, Tab carries on from there.
  const contents = page.getByRole("navigation", { name: "On this page" });
  await contents.getByRole("link", { name: "Remind people" }).press("Enter");
  await page.keyboard.press("Tab");
  expect(await contents.evaluate((el) => el.contains(document.activeElement))).toBe(false);
  await page.goto("/help");
  expect(await fitsWidth(page)).toBe(true);
});

test("a guide that doesn't exist says so", async ({ page }) => {
  await page.goto("/help/no-such-guide");
  await expect(page.getByRole("heading", { name: "We can't find that page" })).toBeVisible();
});

test("pages link to their own guide, in a new tab", async ({ page }) => {
  await signUp(page, uniqueEmail("help"), "Help Co");
  await page.goto("/dashboard/changes");
  const link = page.getByRole("link", { name: "Help with this page" });
  await expect(link).toHaveCount(1);
  const [guide] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await expect(guide.getByRole("heading", { level: 1, name: "Set up a change project" })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/changes$/);
});
