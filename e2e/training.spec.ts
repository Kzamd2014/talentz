import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createDb } from "../src/db";
import { loadSampleTraining } from "../src/db/sample-training";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("a practitioner adds a training program and sets up its surveys in order", async ({ page }) => {
  await signUp(page, uniqueEmail("training"), "Training Co");
  await page.goto("/dashboard/training");
  await expect(page.getByTestId("no-training")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Add a program" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add a training program" })).toBeVisible();

  // A refusal says what to fix, keeps what was typed and goes to the first field.
  await page.getByLabel("Program ends").fill(inDays(1));
  await page.getByRole("button", { name: "Add the program" }).click();
  await expect(page.getByLabel("Program name")).toBeFocused();
  await expect(page.getByText("Give the program a name.")).toBeVisible();
  await expect(page.getByLabel("Program ends")).toHaveValue(inDays(1));
  await expectAccessible(page);

  await page.getByLabel("Program name").fill("Safe lifting");
  await page.getByLabel("Program starts").fill(inDays(0));
  await page.getByRole("button", { name: "Add the program" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Safe lifting" })).toBeVisible();
  await expect(page.getByTestId("no-comparison")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Set up the “before” survey" }).click();
  await expect(page).toHaveURL(/\/assessments\/[^/]+\/questions$/);
  const survey = page.url().replace(/\/questions$/, "");
  await page.goto(survey);
  await page.getByTestId("training-link").getByRole("link", { name: "Safe lifting" }).click();
  await expect(page.getByTestId("stage-after")).toContainText("Open the “before” survey first");
  await expect(page.getByTestId("stage-before")).toContainText("Draft, not open yet");

  await page.goto("/dashboard");
  await expect(page.getByTestId("training-notice")).toContainText("Safe lifting: send the “before” survey");
});

test("the before-and-after view shows combined figures, the caution and works on a phone", async ({ page }) => {
  const owner = uniqueEmail("training-results");
  await signUp(page, owner, "Results Co");
  const sql = db();
  const app = createDb();
  let id = "";
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    id = await loadSampleTraining(app.db, orgId);
  } finally {
    await sql.end();
    await app.client.end();
  }

  await page.goto("/dashboard/training");
  await expect(page.getByTestId("training-list")).toContainText("3 of 3 surveys opened");
  await expectAccessible(page);
  await page.goto(`/dashboard/training/${id}`);
  await expect(page.getByTestId("training-headline")).toBeVisible();
  await expect(page.getByTestId("not-proof")).toContainText("doesn't prove the training caused it");
  const using = page.getByTestId("training-table").getByRole("row", { name: /Using it at work/ });
  await expect(using).toContainText("Not asked");
  await expect(using).toContainText("higher");
  await expect(page.getByTestId("asked-once")).toContainText("The program itself (right after)");
  await expect(page.getByTestId("managers-say")).toContainText("What managers see");
  await expect(page.getByTestId("stage-chart")).toBeVisible();
  // Comments stay on each survey's own results.
  await expect(page.locator("main")).not.toContainText("More practice, fewer slides");
  await expectAccessible(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);

  await page.goto(`/dashboard/training/${id}/edit`);
  await page.getByRole("button", { name: "Delete this program" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page).toHaveURL(/\/dashboard\/training$/);
  await page.goto("/dashboard/assessments");
  await expect(page.getByRole("link", { name: "First-time managers (sample): before the program" })).toBeVisible();
});
