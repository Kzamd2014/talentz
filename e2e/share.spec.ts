import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

const COMMENT = "My manager never listens to the night shift.";

async function addResponses(assessmentId: string, n: number) {
  const sql = db();
  try {
    const items = await sql`select id, type from item where assessment_id = ${assessmentId}`;
    for (let k = 0; k < n; k++) {
      const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${assessmentId}, ${"Ops"}, current_date) returning id`;
      for (const i of items) {
        if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${4})`;
        else await sql`insert into answer (response_id, item_id, comment) values (${r.id}, ${i.id}, ${COMMENT})`;
      }
    }
  } finally {
    await sql.end();
  }
}

test("share a live read-only report with leaders, then turn it off", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("share"), "Share Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Autumn pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];

  // A draft can't be shared yet.
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("share-panel")).toHaveCount(0);

  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await addResponses(id, 4);

  // Make a link while results are still locked.
  await page.goto(`/dashboard/assessments/${id}/results`);
  const panel = page.getByTestId("share-panel");
  await panel.getByLabel("Who is it for?").fill("Leadership team");
  await expect(panel.getByLabel("Link works for")).toHaveValue("30");
  await panel.getByRole("button", { name: "Make link" }).click();
  const linkBox = panel.getByLabel(/Copy this link now/);
  await expect(linkBox).toBeFocused();
  const url = await linkBox.inputValue();
  expect(url).toMatch(/\/r\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByTestId("share-list")).toContainText("Leadership team");
  await expectAccessible(page);

  // A leader with no account opens it: nothing but the count below 5.
  const leaderContext = await browser.newContext();
  const leader = await leaderContext.newPage();
  const path = new URL(url).pathname;
  await leader.goto(path);
  await expect(leader.getByTestId("shared-locked")).toContainText("Fewer than 5 people have answered so far.");
  await expect(leader.getByTestId("shared-locked")).not.toContainText("4");
  await expectAccessible(leader);

  // More answers arrive; the same link now shows the report, without the comments themselves.
  await addResponses(id, 2);
  await leader.reload();
  await expect(leader.getByRole("heading", { level: 1, name: "Autumn pulse" })).toBeVisible();
  await expect(leader.getByTestId("shared-summary")).toContainText("6 people answered.");
  await expect(leader.getByTestId("results-limits")).toContainText("not benchmarks");
  await expect(leader.getByTestId("shared-scores")).toContainText("4.00");
  await expect(leader.getByTestId("shared-themes")).toBeVisible();
  await expect(leader.getByTestId("updated-at")).toContainText("Checks for new figures every minute.");
  // One more answer doesn't move the figures: they change only after every 5 more.
  await addResponses(id, 1);
  await leader.reload();
  await expect(leader.getByTestId("shared-summary")).toContainText("6 people answered.");
  await expect(leader.getByText("These figures are from the first 6 responses.")).toBeVisible();
  const html = await (await leader.request.get(path)).text();
  expect(html).not.toContain("night shift");
  expect(html).toContain("noindex");
  await expectAccessible(leader);

  // Practitioner sees it was opened, then turns it off.
  await page.reload();
  const row = page.getByTestId("share-list").getByRole("row", { name: /Leadership team/ });
  await expect(row).not.toContainText("Not yet");
  await row.getByRole("button", { name: "Turn off the link for Leadership team" }).click();
  await expect(page.getByTestId("share-list")).toContainText("Turned off");
  await expect(page.getByText("The link for Leadership team is turned off.")).toBeFocused();
  await leader.reload();
  await expect(leader.getByRole("heading", { name: "This link isn't available" })).toBeVisible();
  await expectAccessible(leader);
  await expect(leader.locator("body")).not.toContainText("Autumn pulse");
  await leaderContext.close();
});

test("an expired link shows nothing", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("share-expiry"), "Expiry Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Expiring pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");

  await page.goto(`/dashboard/assessments/${id}/results`);
  const panel = page.getByTestId("share-panel");
  await panel.getByLabel("Who is it for?").fill("Board");
  await panel.getByLabel("Link works for").selectOption("7");
  await panel.getByRole("button", { name: "Make link" }).click();
  const url = await panel.getByLabel(/Copy this link now/).inputValue();

  const sql = db();
  try {
    await sql`update report_share set expires_at = now() - interval '1 minute' where assessment_id = ${id}`;
  } finally {
    await sql.end();
  }
  const context = await browser.newContext();
  const leader = await context.newPage();
  await leader.goto(new URL(url).pathname);
  await expect(leader.getByRole("heading", { name: "This link isn't available" })).toBeVisible();
  await context.close();

  await page.reload();
  await expect(page.getByTestId("share-list")).toContainText("Expired");
});
