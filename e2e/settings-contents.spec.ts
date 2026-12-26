import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { expectListedSections, signUp, uniqueEmail } from "./helpers";

test("the list on Settings goes to every section, on a computer and a phone", async ({ page }) => {
  await signUp(page, uniqueEmail("settings-list"), "Settings List Co");
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();

  const list = page.getByRole("navigation", { name: "On this page" });
  const targets = await list.getByRole("link").evaluateAll((links) => links.map((l) => l.getAttribute("href")!.slice(1)));
  const headings = await page.locator("main section > div h2[id], main section h2[id]").evaluateAll((hs) => hs.map((h) => h.id));
  expect(targets).toEqual(headings);

  await list.getByRole("link", { name: "AI features" }).click();
  await expect(page.getByRole("heading", { name: "AI features (optional)" })).toBeInViewport();

  // The page it leads to has the same heading and stays in the document, hidden, after going back.
  await page.getByRole("link", { name: "Open company sign-in" }).click();
  await expect(page).toHaveURL(/settings\/sign-in$/);
  await page.getByRole("link", { name: "Settings" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/settings$/);
  await expectListedSections(page, 12);

  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await list.getByRole("link", { name: "API keys" }).click();
  await expect(page.getByRole("heading", { name: "API keys", exact: true })).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
});
