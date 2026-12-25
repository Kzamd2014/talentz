import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("a wrong address says so and offers a way back", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "We can't find that page" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page.getByTestId("headline")).toBeVisible();
});

test("a missing dashboard page keeps the menu", async ({ page }) => {
  await signUp(page, uniqueEmail("missing"), "Missing Co");
  await page.goto("/dashboard/assessments/00000000-0000-4000-8000-000000000000/results");
  await expect(page.getByTestId("problem")).toContainText("We can't find that page");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Go to Home" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("a lost connection doesn't throw away edited questions", async ({ page, context }) => {
  await signUp(page, uniqueEmail("offline"), "Offline Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByLabel("Assessment name").fill("Team check");
  await page.getByRole("button", { name: "Create draft" }).click();
  const name = page.locator("#assessment-name");
  await name.fill("Team check, edited");
  await context.setOffline(true);
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Your changes are still on this page")).toBeVisible();
  await expect(name).toHaveValue("Team check, edited");
  await context.setOffline(false);
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await page.reload();
  await expect(name).toHaveValue("Team check, edited");
});

test("the whole menu can be reached on a short laptop screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await signUp(page, uniqueEmail("short"), "Short Co");
  const signOut = page.getByRole("button", { name: "Sign out" });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport({ ratio: 1 });
});

test("a new cohort asks for people first when the people list is empty", async ({ page }) => {
  await signUp(page, uniqueEmail("cohort"), "Cohort Co");
  await page.goto("/dashboard/feedback/cohorts");
  await expect(page.getByTestId("cohort-needs-people")).toBeVisible();
  await expect(page.getByRole("link", { name: "people list" })).toHaveAttribute("href", "/dashboard/people");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
