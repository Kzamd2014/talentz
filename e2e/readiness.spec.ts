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

/** Open an assessment and add submitted responses straight to the database. */
async function addResponses(assessmentId: string, list: { rating: number; group: string | null }[]) {
  const sql = db();
  try {
    await sql`update assessment set status = 'open' where id = ${assessmentId}`;
    const items = await sql`select id from item where assessment_id = ${assessmentId} and type = 'rating'`;
    for (const { rating, group } of list) {
      const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${assessmentId}, ${group}, current_date) returning id`;
      for (const i of items) await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
    }
  } finally {
    await sql.end();
  }
}

async function newRound(page: Page, name: string, label: string) {
  await page.getByRole("link", { name: "New assessment for this change" }).click();
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill(name);
  await page.locator("#round-label").fill(label);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  return page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
}

test("readiness view for a change, with the floor kept across rounds", async ({ page }) => {
  await signUp(page, uniqueEmail("readiness"), "Ready Co");

  // A plain assessment has no readiness tab or page.
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Plain pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.getByRole("link", { name: "Results" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Readiness" })).toHaveCount(0);
  const plain = page.url().replace(/\/questions$/, "");
  await page.goto(`${plain}/readiness`);
  await expect(page.getByText("This page could not be found.")).toBeVisible();

  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New CRM");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New CRM" })).toBeVisible();
  const changeUrl = page.url();
  const baseline = await newRound(page, "CRM baseline", "Baseline");
  await page.goto(changeUrl);
  const midpoint = await newRound(page, "CRM mid-point", "Mid-point");

  // Below the floor: nothing but a count.
  await addResponses(baseline, [1, 2, 3, 4].map(() => ({ rating: 2, group: "Sales" })));
  await page.goto(`/dashboard/assessments/${baseline}/readiness`);
  await expect(page.getByTestId("readiness-locked")).toContainText("Readiness shows at 5 responses");
  await expectAccessible(page);
  const lockedHtml = await (await page.request.get(`/dashboard/assessments/${baseline}/readiness`)).text();
  for (const leak of ["Sales", "2.00", "Not ready yet"]) expect(lockedHtml).not.toContain(leak);

  // Exactly 5 unlocks it. One group covering everyone repeats the overall figure, so it shows.
  await addResponses(baseline, [{ rating: 2, group: "Sales" }]);
  await page.goto(`/dashboard/assessments/${baseline}/readiness`);
  await expect(page.getByTestId("readiness-summary")).toContainText("5 people answered.");
  const heatmap = page.getByTestId("readiness-heatmap");
  await expect(heatmap.getByRole("row", { name: /Sales/ }).getByRole("cell").first()).toHaveText("2.00, not ready yet");
  await expect(page.getByTestId("heatmap-key")).toContainText("Not ready yet (under 3)");
  await expectAccessible(page);

  // One more answer doesn't move the figures while the survey is open: they move only in steps of 5.
  await addResponses(baseline, [{ rating: 4, group: "Ops" }]);
  await page.goto(`/dashboard/assessments/${baseline}/readiness`);
  await expect(page.getByTestId("readiness-summary")).toContainText("5 people answered.");
  // At 10 with a group of 1, Sales could be worked out by subtraction, so both are withheld.
  await addResponses(baseline, [1, 2, 3, 4].map(() => ({ rating: 2, group: "Sales" })));
  // Mid-point at 4: the step stays withheld.
  await addResponses(midpoint, [1, 2, 3, 4].map(() => ({ rating: 4, group: "Ops" })));
  await page.goto(`/dashboard/assessments/${baseline}/readiness`);
  await page.getByRole("link", { name: "Readiness" }).waitFor();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Readiness: CRM baseline");
  await expect(page.getByTestId("readiness-summary")).toContainText("10 people answered.");
  await expect(page.getByTestId("readiness-summary")).toContainText("not ready yet (2.20 of 5)");
  await expect(page.getByTestId("readiness-table")).toContainText("Not ready yet");
  await expect(heatmap.getByRole("row", { name: /Sales/ })).toContainText("Withheld to protect anonymity");
  await expect(heatmap.getByRole("row", { name: /Ops/ })).toContainText("Withheld to protect anonymity");
  await expect(page.getByTestId("readiness-rounds")).toContainText("Shows at 5 responses (4 so far)");
  await expect(page.getByTestId("step-withheld")).toBeVisible();
  await expectAccessible(page);

  // Mid-point at 10, two groups of 5: both show, and the movement shows.
  await addResponses(midpoint, [{ rating: 4, group: "Ops" }, ...[1, 2, 3, 4, 5].map(() => ({ rating: 4, group: "Sales" }))]);
  await page.getByTestId("readiness-rounds").getByRole("link", { name: "Mid-point" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Readiness: CRM mid-point");
  for (const group of ["Ops", "Sales"]) {
    await expect(heatmap.getByRole("row", { name: new RegExp(group) }).getByRole("cell").first()).toHaveText("4.00, ready");
  }
  const step = page.getByTestId("readiness-step");
  await expect(step.getByRole("row", { name: /Overall/ })).toContainText("2.204.00+1.80");
  await expectAccessible(page);

  // Keyboard users reach the print button and can scroll the wide tables.
  await page.getByRole("button", { name: "Save as PDF" }).focus();
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeFocused();
  // A table is only a stop for the keyboard when it is wider than the screen.
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 240, height: 740 });
  await page.getByRole("region", { name: "Table of readiness by group" }).focus();
  await expect(page.getByRole("region", { name: "Table of readiness by group" })).toBeFocused();
  await page.setViewportSize(desktop);

  // The print copy drops the button.
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeHidden();
});

test("the change readiness template is in the builder and gets the readiness view", async ({ page }) => {
  await signUp(page, uniqueEmail("readiness-template"), "Template Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Change readiness/ }).check();
  await page.getByLabel("Assessment name").fill("Readiness check");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.locator("main")).toContainText("I understand why this change is happening.");
  await expect(page.getByRole("textbox", { name: "Open question 2", exact: true })).toHaveValue("What worries you about this change, if anything?");

  // Not in a change, but built from the readiness template, so the tab shows.
  await page.getByRole("link", { name: "Readiness" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Readiness: Readiness check");
  await expect(page.getByTestId("readiness-locked")).toContainText("Readiness shows at 5 responses");
  await expect(page.getByTestId("readiness-rounds")).toHaveCount(0);
  await expectAccessible(page);
});

test("the picker says what templates are, and the published questions get the readiness view", async ({ page }) => {
  await signUp(page, uniqueEmail("readiness-published"), "Published Co");
  await page.goto("/dashboard/assessments/new");
  await expect(page.getByTestId("template-limits")).toContainText("haven't been tested for reliability or validity");
  await page.getByRole("radio", { name: /published questions/ }).check();
  await expect(page.locator("main")).toContainText("Shea et al., 2014, CC BY 2.0");
  await page.getByLabel("Assessment name").fill("Published check");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.locator("main")).toContainText("People who work here are committed to implementing this change.");
  await expect(page.getByRole("link", { name: "Readiness" })).toBeVisible();
});
