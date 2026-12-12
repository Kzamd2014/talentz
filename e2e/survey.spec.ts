import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

const SURVEY_LINK = /https?:\/\/\S+\/s\/[A-Za-z0-9_-]{43}/;

/** Sign up, open an engagement pulse and email links to the given people. Returns their links. */
async function openSurvey(page: Page, people: string[]) {
  await signUp(page, uniqueEmail("surveyor"), "Survey Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Winter pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");
  await page.getByRole("link", { name: "People and links" }).click();
  await page.getByLabel("Paste email addresses").fill(people.join("\n"));
  await page.getByRole("button", { name: "Add people" }).click();
  await page.getByRole("link", { name: "Overview" }).click();
  // Wait for the Overview itself: the People page, kept hidden after leaving it, has the same button.
  await expect(page.getByTestId("next-step")).toBeVisible();
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await page.getByRole("link", { name: "People and links" }).click();
  await page.getByRole("button", { name: /Email links to/ }).click();
  await expect(page.getByTestId("send-summary")).toBeVisible();
  const links = await Promise.all(people.map((p) => getLinkFromEmail(p, SURVEY_LINK)));
  return { base, links };
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

const statements = (page: Page) => page.locator("form fieldset");

test("answer, come back later, send once", async ({ page, context }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const person = `ria-${tag}@example.com`;
  const { links } = await openSurvey(page, [person]);
  const link = links[0];

  // Log out, so the respondent sees what anyone would.
  await context.clearCookies();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Winter pulse" })).toBeVisible();
  await expectNoAxeViolations(page);

  const total = await statements(page).count();
  expect(total).toBeGreaterThan(5);
  await expect(page.getByTestId("answered-count")).toHaveText(`0 of ${total} statements answered`);

  // Answer the first statement with the keyboard: Tab into the group, arrows to move.
  await statements(page).first().getByRole("radio").first().focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(statements(page).first().getByRole("radio", { name: "Neither agree nor disagree" })).toBeChecked();

  // Answer a few more with the mouse and add a comment, then save and leave.
  await statements(page).nth(1).getByText("Agree", { exact: true }).click();
  await statements(page).nth(2).getByText("Strongly agree", { exact: true }).click();
  await page.locator("form textarea").first().fill("More time to plan, please.");
  await page.getByRole("button", { name: "Save and finish later" }).click();
  await expect(page.getByTestId("save-status")).toHaveText(/Saved\. Open the same link/);

  // Come back with the same link: progress is there.
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page.getByTestId("welcome-back")).toBeVisible();
  await expect(page.getByTestId("answered-count")).toHaveText(`3 of ${total} statements answered`);
  await expect(statements(page).nth(1).getByRole("radio", { name: "Agree", exact: true })).toBeChecked();
  await expect(page.locator("form textarea").first()).toHaveValue("More time to plan, please.");

  // Autosave also keeps answers without pressing save.
  await statements(page).nth(3).getByText("Disagree", { exact: true }).click();
  await expect(page.getByTestId("save-status")).toHaveText("Your answers are saved as you go.");
  await page.reload();
  await expect(page.getByTestId("answered-count")).toHaveText(`4 of ${total} statements answered`);

  // Sending with gaps lists what's missing.
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.locator("#survey-error")).toContainText(`Please answer ${total - 4} more statements`);
  await expect(page.locator("#survey-error")).toBeFocused();
  await expectNoAxeViolations(page);

  // Fill in the rest and send.
  for (let i = 4; i < total; i++) await statements(page).nth(i).getByText("Agree", { exact: true }).click();
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.getByTestId("survey-thanks")).toBeVisible();

  // The same link can't be used again.
  await page.goto(link);
  await expect(page.getByText("You've already answered")).toBeVisible();
  await expect(page.getByText("Winter pulse")).toHaveCount(0);
  await expectNoAxeViolations(page);

  // The stored response holds no invite or email, and the saved progress is gone.
  const sql = db();
  try {
    const cols = await sql`select column_name from information_schema.columns where table_name = 'response' order by column_name`;
    expect(cols.map((c) => c.column_name)).toEqual(["assessment_id", "group_tag", "id", "submitted_on"]);
    const drafts = await sql`select d.id from draft_answer d join invite i on i.id = d.invite_id where i.email = ${person}`;
    expect(drafts).toHaveLength(0);
  } finally {
    await sql.end();
  }
});

test("closed and broken links say so without revealing the survey", async ({ page, context }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const { base, links } = await openSurvey(page, [`sol-${tag}@example.com`]);
  await page.goto(base);
  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed");
  await context.clearCookies();

  await page.goto(links[0]);
  await expect(page.getByText("This survey is closed")).toBeVisible();
  await expect(page.getByText("Winter pulse")).toHaveCount(0);
  await expectNoAxeViolations(page);

  await page.goto(links[0].replace(/.{4}$/, "AAAA"));
  await expect(page.getByText("This link doesn't work")).toBeVisible();
  await expectNoAxeViolations(page);
});

test("works on a phone", async ({ page, context }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const { links } = await openSurvey(page, [`pia-${tag}@example.com`]);
  await context.clearCookies();
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto(links[0]);
  await expect(page.getByRole("heading", { name: "Winter pulse" })).toBeVisible();
  // Nothing wider than the screen, and the answer choices are big enough to tap.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const box = (await statements(page).first().locator("label").first().boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(40);
  expect(box.width).toBeGreaterThan(300);
  await expect(page.getByRole("button", { name: "Send my answers" })).toBeVisible();
  await expectNoAxeViolations(page);
});
