import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, signUp, uniqueEmail } from "./helpers";

/** No axe violations, once the streamed page has settled. */
async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

/** Create an engagement pulse through the UI and return its id. */
async function newPulse(page: Page) {
  await signUp(page, uniqueEmail("results"), "Plan Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Spring pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  return page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
}

const COMMENTS = [
  "The workload is too much right now.",
  "More updates from leadership, please.",
  "Our laptops are slow.",
  "Workload has been heavy since spring.",
  "Parking near the office.",
];

/** Add submitted responses straight to the database: each rates every statement `rating`. */
async function addResponses(assessmentId: string, list: { rating: number; group: string | null }[]) {
  const sql = db();
  try {
    const items = await sql`select id, type from item where assessment_id = ${assessmentId}`;
    for (const [n, { rating, group }] of list.entries()) {
      const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${assessmentId}, ${group}, current_date) returning id`;
      for (const i of items) {
        if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
        else await sql`insert into answer (response_id, item_id, comment) values (${r.id}, ${i.id}, ${COMMENTS[n % COMMENTS.length]})`;
      }
    }
  } finally {
    await sql.end();
  }
}

test("action plan: locked under 5, drafted, edited, saved and shown in the report", async ({ page }) => {
  const id = await newPulse(page);
  await addResponses(id, Array.from({ length: 4 }, () => ({ rating: 2, group: null })));
  await page.goto(`/dashboard/assessments/${id}/plan`);
  await expect(page.getByTestId("plan-locked")).toContainText("unlocks at 5 responses");
  const lockedHtml = await (await page.request.get(`/dashboard/assessments/${id}/plan`)).text();
  expect(lockedHtml).not.toContain("Improve");

  await addResponses(id, [{ rating: 2, group: null }]);
  await page.reload();
  await expect(page.getByTestId("plan-source")).toContainText("A draft built from the largest gaps");
  const items = page.getByTestId("plan-item");
  await expect(items).toHaveCount(5);
  await expect(page.locator("#title-0")).toHaveValue("Improve clarity");
  await expect(page.locator("#detail-0")).toHaveValue(/Ideas: Agree the team's top three priorities/);
  await expect(page.getByTestId("send-to-tasks")).toContainText("Save the plan first");
  await expectAccessible(page);

  // Edit, add, remove and reorder with the keyboard-reachable buttons.
  await page.locator("#title-0").fill("Agree quarterly priorities");
  await page.locator("#owner-0").fill("Team leads");
  await page.locator("#due-0").fill("2027-03-31");
  await page.locator("#status-0").selectOption("done");
  await page.getByRole("button", { name: "Remove priority 5" }).click();
  await expect(page.locator("#title-3")).toBeFocused();
  await expect(page.getByTestId("plan-status")).toHaveText("Priority 5 removed. Save the plan to keep the change.");
  await page.getByRole("button", { name: "Remove priority 4" }).click();
  // At the top "Up" is switched off, so the place kept is the button beside it.
  await page.getByRole("button", { name: "Move priority 2 up" }).click();
  await expect(page.getByRole("button", { name: "Move priority 1 down" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Move priority 2 down" })).toBeFocused();
  await page.getByRole("button", { name: "Add a priority" }).click();
  await expect(page.locator("#title-5")).toBeFocused();
  await page.keyboard.type("Fix slow laptops");
  await page.getByRole("button", { name: "Move priority 4 up" }).click();
  await expect(page.getByRole("button", { name: "Move priority 3 up" })).toBeFocused();

  // A blank title is refused with a plain message.
  await page.getByRole("button", { name: "Add a priority" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("plan-status")).toHaveText("Priority 5 needs a title.");
  await page.getByRole("button", { name: "Remove priority 5" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("plan-status")).toContainText("Plan saved. It now appears at the end of the report");

  // The saved plan comes back after a reload and appears in the report.
  await page.reload();
  await expect(page.getByTestId("plan-source")).toContainText("Your saved plan");
  await expect(items).toHaveCount(4);
  await expect(page.locator("input[id^=title-]").nth(2)).toHaveValue("Fix slow laptops");
  await page.goto(`/dashboard/assessments/${id}/results`);
  const report = page.getByTestId("report-plan");
  await expect(report.locator("li")).toHaveCount(4);
  await expect(report.locator("li").first()).toContainText("1. Agree quarterly priorities");
  await expect(report.locator("li").first()).toContainText("Who: Team leads · By when: Mar 31, 2027 · Done ");
  await expect(page.getByTestId("plan-progress")).toHaveText("1 of 4 priorities done.");
  await expect(report.locator("li").nth(2)).toContainText("3. Fix slow laptops");

  // The saved plan downloads as a file Asana or Jira can import.
  await page.goto(`/dashboard/assessments/${id}/plan`);
  const tasks = page.getByTestId("send-to-tasks");
  for (const name of ["Asana", "Jira"]) await tasks.getByText(`How to import into ${name}`).click();
  await expectAccessible(page);
  const [download] = await Promise.all([page.waitForEvent("download"), tasks.getByRole("link", { name: "Download for Asana" }).click()]);
  expect(download.suggestedFilename()).toBe("action-plan-asana.csv");
  const file = await (await page.request.get(download.url())).text();
  expect(file).toContain('"Name","Description","Assignee","Due Date"');
  expect(file).toContain('"Agree quarterly priorities"');
  expect(file).toContain("Who: Team leads");
  expect(file).toContain('"03/31/2027"');

  // A plan saved before due dates were dates keeps its phrase until it is replaced or cleared.
  const sql = db();
  try {
    await sql`update action_plan set content = ${sql.json({ items: [{ title: "An older action", due: "end of March" }] })} where assessment_id = ${id}`;
  } finally {
    await sql.end();
  }
  await page.goto(`/dashboard/assessments/${id}/plan`);
  await expect(page.getByTestId("plan-item")).toContainText("Saved as “end of March”");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Clear “end of March”" }).press("Enter");
  await expect(page.locator("#due-0")).toBeFocused();
  await expect(page.getByTestId("plan-item")).not.toContainText("end of March");

  // Start over needs a second click, then brings back the draft.
  await page.goto(`/dashboard/assessments/${id}/plan`);
  await page.getByRole("button", { name: "Start over from the suggestions" }).press("Enter");
  await expect(page.getByRole("button", { name: "Keep my plan" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Start over from the suggestions" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Delete and start over" }).click();
  await expect(page.getByTestId("plan-source")).toContainText("A draft built from the largest gaps");
  await expect(page.locator("#title-0")).toHaveValue("Improve clarity");
});
