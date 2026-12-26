import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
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
  // The title streams in with the page, so it can be missing for a moment after a save.
  await expect(page).toHaveTitle(/\S/);
  // A button fading back after a save has too little contrast for a moment.
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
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

test("losing the connection keeps every answer on the page", async ({ page, context }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const { links } = await openSurvey(page, [`noa-${tag}@example.com`]);
  await context.clearCookies();
  await page.goto(links[0]);
  const total = await statements(page).count();

  // An autosave without a connection says so, and catches up once it is back.
  await context.setOffline(true);
  await statements(page).nth(0).getByText("Agree", { exact: true }).click();
  await expect(page.getByTestId("save-status")).toHaveText(/Not saved.*still on this page/);
  await expectNoAxeViolations(page);
  await context.setOffline(false);
  await expect(page.getByTestId("save-status")).toHaveText("Your answers are saved as you go.");

  // Sending without a connection keeps the answers and lets people try again.
  for (let i = 1; i < total; i++) await statements(page).nth(i).getByText("Agree", { exact: true }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.locator("#survey-error")).toContainText("We couldn't confirm that your answers were sent");
  await expect(page.locator("#survey-error")).toBeFocused();
  await expect(page.getByTestId("answered-count")).toHaveText(`${total} of ${total} statements answered`);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.getByTestId("survey-thanks")).toBeVisible();
  await expect(page.getByTestId("survey-thanks")).toBeFocused();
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

test("the privacy notice comes before the first question and can be read again from the bottom", async ({ page, context }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const { links } = await openSurvey(page, [`pia-${tag}@example.com`]);

  // The owner adds a contact and a policy link.
  await page.goto("/dashboard/settings");
  await page.getByLabel("Who to contact with questions (optional)").fill("privacy@survey.test");
  await page.getByLabel("Link to your privacy policy (optional)").fill("http://survey.test/privacy");
  await page.getByRole("button", { name: "Save privacy notice" }).click();
  await expect(page.getByText("Enter a full web address that starts with https://")).toBeVisible();
  await page.getByLabel("Link to your privacy policy (optional)").fill("https://survey.test/privacy");
  await page.getByRole("button", { name: "Save privacy notice" }).click();
  await expect(page.getByTestId("privacy-status")).toContainText("Saved.");
  await expect(page.getByRole("button", { name: "Save privacy notice" })).toBeFocused();

  await context.clearCookies();
  await page.goto(links[0]);
  const notice = page.getByTestId("privacy-notice");
  const summary = notice.locator("summary");
  await expect(summary).toHaveText("Privacy notice: what is collected and who sees it");
  // It sits above the first statement.
  await expect(statements(page).first()).toBeVisible();
  const noticeBox = await notice.boundingBox();
  const firstQuestion = await statements(page).first().boundingBox();
  expect(noticeBox!.y).toBeLessThan(firstQuestion!.y);

  await summary.click();
  await expect(notice).toContainText("stored without your name or email address");
  await expect(notice).toContainText("at least 5 people");
  await expect(notice).toContainText("contact privacy@survey.test");
  await expect(notice.getByRole("link", { name: /Read the full privacy policy/ })).toHaveAttribute("href", "https://survey.test/privacy");
  await expectNoAxeViolations(page);
  await summary.click();

  // From the bottom of the survey, the link opens it again and moves focus there.
  await page.getByRole("link", { name: "Read the privacy notice" }).focus();
  await page.keyboard.press("Enter");
  await expect(notice).toHaveAttribute("open", "");
  await expect(summary).toBeFocused();
});

test("the closing date can be added to a calendar without saying whose link it was", async ({ page, context }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const { base, links } = await openSurvey(page, [`cal-${tag}@example.com`]);
  // No close date yet: nothing to add.
  await page.goto(links[0]);
  await expect(statements(page).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Add closing date to calendar" })).toHaveCount(0);

  await page.goto(base);
  await page.locator('input[type="date"]').fill("2030-03-15");
  await page.getByRole("button", { name: "Save close date" }).click();
  await expect(page.getByText(/^Closes at the end of/)).toBeVisible();
  // The practitioner's own entry names the survey and says calendars don't update.
  const own = await page.request.get((await page.getByRole("link", { name: "Add closing date to calendar" }).getAttribute("href"))!);
  expect(await own.text()).toContain("SUMMARY:Survey closes at 23:59: Winter pulse");
  await expect(page.getByText("If this date changes, add it again.")).toBeVisible();
  await expectNoAxeViolations(page);
  await context.clearCookies();

  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(links[0]);
  await expect(page.getByTestId("survey-closing")).toContainText("March 15, 2030");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectNoAxeViolations(page);
  // Text at twice the size still fits: the button wraps.
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  const button = (await page.getByRole("link", { name: "Add closing date to calendar" }).boundingBox())!;
  expect(button.x + button.width).toBeLessThanOrEqual(320);

  const downloaded = page.waitForEvent("download");
  await page.getByRole("link", { name: "Add closing date to calendar" }).focus();
  await page.keyboard.press("Enter");
  const download = await downloaded;
  // The address holds the day and time only, never the private link.
  expect(new URL(download.url()).pathname + new URL(download.url()).search).toBe("/calendar/survey-closes.ics?on=2030-03-15&at=23:59");
  const file = await readFile(await download.path(), "utf8");
  expect(file).toContain("DTSTART;VALUE=DATE:20300315");
  expect(file).toContain("SUMMARY:Survey closes at 23:59");
  expect(file).not.toContain("Winter pulse");
  expect(file).not.toContain("Survey Co");
  // Adding the date is not answering: the link still works as before.
  await expect(statements(page).first()).toBeVisible();
});

test("answers given while the page is still loading count, and nothing can be sent before then", async ({ page, browser }) => {
  const { links } = await openSurvey(page, [uniqueEmail("early")]);
  const context = await browser.newContext();
  const person = await context.newPage();
  // Hold the page's scripts back, as a slow connection does.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await person.route(/\.js(\?|$)/, async (route) => {
    await held;
    await route.continue();
  });
  await person.goto(links[0]!, { waitUntil: "commit" });
  await expect(statements(person).first()).toBeVisible();
  await expect(person.getByRole("button", { name: "Send my answers" })).toBeDisabled();
  // A browser must not refill the form: refilled answers would count as this person's.
  await expect(person.locator("form")).toHaveAttribute("autocomplete", "off");
  await statements(person).nth(0).getByText("Agree", { exact: true }).click();
  await statements(person).nth(1).getByText("Strongly agree", { exact: true }).click();
  await person.locator("form textarea").first().fill("Written early");
  await expect(person.getByTestId("answered-count")).toHaveText(/^0 of/);
  release();
  await expect(person.getByTestId("answered-count")).toHaveText(/^2 of/);
  await expect(person.getByTestId("save-status")).toContainText("saved", { ignoreCase: true });
  await statements(person).nth(2).getByText("Agree", { exact: true }).click();
  await expect(person.getByTestId("answered-count")).toHaveText(/^3 of/);
  await expect(person.locator("form textarea").first()).toHaveValue("Written early");
  await person.getByRole("button", { name: "Save and finish later" }).click();
  await expect(person.getByTestId("save-status")).toContainText("Open the same link");
  await person.unroute(/\.js(\?|$)/);
  await person.reload();
  await expect(person.getByTestId("answered-count")).toHaveText(/^3 of/);
  await expect(person.locator("form textarea").first()).toHaveValue("Written early");
  await context.close();
});
