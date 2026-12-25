import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getEmails, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

const SURVEY_LINK = /https?:\/\/\S+\/s\/[A-Za-z0-9_-]{43}/;

async function noViolations(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass();
}

test("a leaver survey stays open, says nothing when one person answers, and shows results in batches", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("ongoing"), "Leaver Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Leaver survey/ }).check();
  await page.getByLabel("Assessment name").fill("Leavers 2027");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");
  const id = base.split("/").pop()!;

  // The template starts as an ongoing survey; the choice is saved as soon as it is made.
  await page.getByRole("link", { name: "Overview" }).click();
  const ongoing = page.getByRole("radio", { name: "Keep it open as people come and go" });
  await expect(ongoing).toBeChecked();
  await noViolations(page);
  await page.getByRole("radio", { name: "Ask everyone once" }).check();
  await expect(page.getByTestId("ongoing-close-note")).toHaveCount(0);
  await page.getByRole("radio", { name: "Ask everyone once" }).press("ArrowDown");
  await expect(ongoing).toBeChecked();
  await expect(page.getByTestId("ongoing-saved")).toHaveText("Saved.");
  await expect(page.getByTestId("ongoing-close-note")).toContainText("runs for a year");
  await page.locator("section", { has: page.locator("#status-heading") }).getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Open.");
  await expect(ongoing).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove close date" })).toHaveCount(0);

  // One person leaves, gets a link and answers.
  await page.goto(`${base}/people`);
  await expect(page.getByRole("heading", { name: "Access codes" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Remind people/ })).toHaveCount(0);
  const leaver = uniqueEmail("leaver");
  await page.getByLabel("Paste email addresses").fill(leaver);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toHaveText("Added 1 person.");
  await page.getByRole("button", { name: "Email links to 1 person" }).click();
  await expect(page.getByTestId("send-summary")).toHaveText("Sent 1 invitation.");
  await noViolations(page);
  const before = await page.locator("main").innerText();

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(await getLinkFromEmail(leaver, SURVEY_LINK));
  // They are told how a survey that stays open handles their answers and address.
  await expect(visitor.getByTestId("anonymity-promise")).toContainText("only in groups of 5 or more");
  await visitor.getByRole("link", { name: "Read the privacy notice" }).click();
  await expect(visitor.getByText("It is deleted about 30 days after the link is sent")).toBeVisible();
  await noViolations(visitor);
  const statements = visitor.locator("form fieldset");
  await expect(statements).toHaveCount(13);
  for (let i = 0; i < 12; i++) await statements.nth(i).getByText("Agree", { exact: true }).click();
  // The last one is a score from 0 to 10.
  await statements.nth(12).getByRole("radio", { name: "8", exact: true }).check();
  await visitor.getByRole("button", { name: "Send my answers" }).click();
  await expect(visitor.getByRole("heading", { name: /Thank you/ })).toBeVisible();
  expect(await getEmails(leaver)).toHaveLength(1);

  // Nothing the practitioner sees has changed, apart from the note that the link was sent.
  await page.goto(`${base}/people`);
  await expect(page.getByRole("cell", { name: leaver })).toBeVisible();
  expect((await page.locator("main").innerText()).replace(/\s+/g, " ")).toBe(before.replace("Sent 1 invitation.", "").replace("Added 1 person.", "").replace(/\s+/g, " "));
  await page.goto(base);
  await expect(page.getByTestId("response-count")).toHaveText("0");
  await page.goto(`${base}/results`);
  await expect(page.getByTestId("ongoing-locked")).toContainText("stays open as people come and go");
  await expect(page.getByTestId("locked-count")).toHaveCount(0);
  await noViolations(page);

  // A quarter later, with five more answers in.
  const sql = db();
  try {
    await sql`update response set submitted_on = '2026-01-01' where assessment_id = ${id}`;
    for (let n = 0; n < 5; n++) {
      const [r] = await sql`insert into response (assessment_id, submitted_on) values (${id}, '2026-01-01') returning id`;
      await sql`insert into answer (response_id, item_id, rating) select ${r.id}, id, 2 from item where assessment_id = ${id} and type = 'rating'`;
    }
  } finally {
    await sql.end();
  }
  await page.goto(base);
  await expect(page.getByTestId("response-count")).toHaveText("6");
  await page.goto(`${base}/results`);
  await expect(page.getByTestId("ongoing-note")).toContainText("batches of 5 or more");
  await expect(page.getByTestId("overall-score")).toContainText("2.33");
  await noViolations(page);

  // Closing is final.
  await page.goto(base);
  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByRole("button", { name: "Close for good" })).toBeFocused();
  await page.getByRole("button", { name: "Keep it open" }).click();
  await expect(page.getByRole("button", { name: "Close now" })).toBeFocused();
  await page.getByRole("button", { name: "Close now" }).click();
  await page.getByRole("button", { name: "Close for good" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed.");
  await expect(page.getByRole("heading", { name: "Status" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Reopen" })).toHaveCount(0);
  await noViolations(page);
});
