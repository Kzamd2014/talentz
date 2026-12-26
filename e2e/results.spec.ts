import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, expectListedSections, signUp, uniqueEmail } from "./helpers";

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
  await signUp(page, uniqueEmail("results"), "Results Co");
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

test("results stay locked below 5 responses, with nothing sent to the browser", async ({ page }) => {
  const id = await newPulse(page);
  await addResponses(id, [
    { rating: 5, group: "Ops" },
    { rating: 4, group: "Ops" },
    { rating: 2, group: "Sales" },
    { rating: 1, group: null },
  ]);

  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByTestId("results-locked")).toContainText("Results unlock at 5 responses");
  await expect(page.getByTestId("locked-count")).toHaveText("4 people have");
  await expectAccessible(page);

  // The page the server sends holds no scores, statements, groups or comments.
  const html = await (await page.request.get(`/dashboard/assessments/${id}/results`)).text();
  expect(html).toContain("Results unlock at");
  for (const leak of ["workload", "Workload", "laptops", "Ops", "Sales", "My priorities", "Clarity", "3.00", "Overall score"]) {
    expect(html).not.toContain(leak);
  }
});

test("results at 5+ responses: scores, gaps largest first, groups under 5 hidden", async ({ page }) => {
  const id = await newPulse(page);
  // Targets so there are gaps: Clarity 4.5, Support 4, others none.
  const sql = db();
  try {
    await sql`update competency set target_level = null where assessment_id = ${id}`;
    await sql`update competency set target_level = 4.5 where assessment_id = ${id} and name = 'Clarity'`;
    await sql`update competency set target_level = 4 where assessment_id = ${id} and name = 'Support'`;
  } finally {
    await sql.end();
  }
  // Ops 5 x rating 4, Sales 3 x rating 1, Fin 2 x rating 2: overall (20 + 3 + 4) / 10 = 2.7.
  await addResponses(id, [
    ...Array.from({ length: 5 }, () => ({ rating: 4, group: "Ops" })),
    ...Array.from({ length: 3 }, () => ({ rating: 1, group: "Sales" })),
    ...Array.from({ length: 2 }, () => ({ rating: 2, group: "Fin" })),
  ]);

  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("link", { name: "Results" }).click();
  await expect(page.getByTestId("overall-score")).toContainText("2.70");

  // Gap table: Clarity (4.5 - 2.7 = 1.80) before Support (1.30).
  const gapRows = page.getByTestId("gap-table").locator("tbody tr");
  await expect(gapRows).toHaveCount(2);
  await expect(gapRows.nth(0)).toContainText("Clarity");
  await expect(gapRows.nth(0)).toContainText("\u22121.80");
  await expect(gapRows.nth(1)).toContainText("Support");

  // Ops shows; Sales and Fin are hidden. Together they are 5, so Ops can't be used to work them out.
  const groupTable = page.getByTestId("group-table");
  await expect(groupTable.getByRole("columnheader", { name: /Ops/ })).toBeVisible();
  await expect(groupTable).not.toContainText("Sales");
  await expect(page.getByTestId("hidden-groups")).toContainText("Fin, Sales");

  // Every chart has a table a screen reader can read, and can be shown as a table.
  await expect(page.getByRole("table", { name: "Score by theme", exact: true })).toBeAttached();
  await expect(page.getByRole("table", { name: /How people answered/ })).toBeAttached();
  await page.getByRole("button", { name: "Show as table" }).first().click();
  await expect(page.getByRole("table", { name: "Score by theme", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Score by theme", exact: true }).getByRole("row", { name: /Clarity/ })).toContainText("2.70");

  // Comment themes, biggest first, with counts and examples. Each response
  // answered every open question, so each comment text appears once per question.
  const perQuestion = await page.locator("#themes-heading ~ p").first().textContent();
  expect(perQuestion).toMatch(/^\d+ comments/);
  const firstTheme = page.getByTestId("theme-list").locator(":scope > li").first();
  await expect(firstTheme.getByRole("heading")).toHaveText("Workload and time");
  await expect(firstTheme).toContainText("Workload has been heavy since spring.");
  await expect(page.getByTestId("theme-list")).toContainText("Other comments");
  // Comments are never shown by group.
  await expect(page.getByTestId("group-table")).not.toContainText("laptops");

  // Explore: everyone by default, open a theme to see its statements.
  const explorer = page.getByTestId("explorer");
  await expect(page.getByTestId("explorer-summary")).toContainText("Everyone: 10 responses, overall 2.70 of 5");
  await explorer.getByRole("button", { name: /Clarity/ }).click();
  await expect(explorer.getByRole("list", { name: "Statements in Clarity" }).getByRole("listitem").first()).toContainText("2.70");
  // Only Ops is offered; within a group, statement figures are never shown.
  await expect(explorer.getByRole("radio")).toHaveCount(2);
  await expect(page.getByTestId("explorer-hidden-groups")).toContainText("Fin, Sales");
  // Keyboard only: arrow keys move between the radio buttons.
  await explorer.getByRole("radio", { name: /Everyone/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(explorer.getByRole("radio", { name: /Ops/ })).toBeChecked();
  await expect(page.getByTestId("explorer-summary")).toContainText("Ops: 5 responses, overall 4.00 of 5");
  await expect(explorer.getByRole("list", { name: /Statements in/ })).toHaveCount(0);
  await expect(page.getByTestId("explorer-group-note")).toBeVisible();

  await expectAccessible(page);
  await expectListedSections(page, 7);
});

test("the report prints cleanly for Save as PDF", async ({ page }) => {
  const id = await newPulse(page);
  await addResponses(id, Array.from({ length: 6 }, (_, n) => ({ rating: 2 + (n % 3), group: n < 5 ? "Ops" : null })));
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeVisible();
  await expect(page.getByTestId("print-chart").first()).toBeHidden();

  await page.emulateMedia({ media: "print" });
  // No dashboard menus or buttons; organization and assessment name at the top.
  await expect(page.getByRole("button", { name: "Sign out" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Assessment sections" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Show as table" })).toHaveCount(0);
  await expect(page.getByTestId("report-org")).toHaveText("Results Co");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Spring pulse");
  // An empty action plan section isn't printed.
  await expect(page.getByRole("heading", { name: "Action plan" })).toBeHidden();

  // Charts print at a fixed width that fits the page.
  const printCharts = page.getByTestId("print-chart");
  await expect(printCharts).toHaveCount(2);
  for (const chart of await printCharts.all()) {
    await expect(chart).toBeVisible();
    const svg = chart.locator("svg.recharts-surface").first();
    await expect(svg).toHaveAttribute("width", "600");
    expect(await svg.locator(".recharts-rectangle").count()).toBeGreaterThan(0);
  }

  // Chromium can make the PDF itself.
  const pdf = await page.pdf({ format: "A4", printBackground: true, path: "test-results/report.pdf" });
  expect(pdf.byteLength).toBeGreaterThan(20_000);
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)!.length).toBeGreaterThanOrEqual(2);
});

test("run again as a new round and see the change", async ({ page }) => {
  const id = await newPulse(page);
  await page.goto(`/dashboard/assessments/${id}`);
  await expect(page.getByRole("heading", { name: "Run it again" })).toHaveCount(0);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await addResponses(id, Array.from({ length: 5 }, () => ({ rating: 2, group: null })));

  await page.getByRole("button", { name: "Start round 2" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const round2 = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
  expect(round2).not.toBe(id);
  await expect(page.locator("#assessment-name")).toHaveValue("Spring pulse");

  await page.goto(`/dashboard/assessments/${round2}`);
  await expect(page.getByTestId("round-text")).toContainText("Round 2");
  await expect(page.getByTestId("response-count")).toHaveText("0");
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");

  // Results stay locked until round 2 has 5 responses; then the change shows.
  await addResponses(round2, Array.from({ length: 5 }, () => ({ rating: 4, group: null })));
  await page.goto(`/dashboard/assessments/${round2}/results`);
  const table = page.getByTestId("change-table");
  await expect(page.getByRole("heading", { name: "Change since round 1" })).toBeVisible();
  await expect(table.getByRole("row", { name: /Clarity/ })).toContainText("2.004.00+2.00");
  await expect(table.getByRole("row", { name: /Overall/ })).toContainText("+2.00");
  // The explorer compares with round 1 by default.
  await expect(page.getByTestId("explorer-summary")).toContainText("+2.00 since round 1");
  await expect(page.getByLabel("Compare with")).toHaveValue(id);
  const section = page.getByTestId("explorer").getByRole("button", { name: /Clarity/ });
  await section.focus();
  await page.keyboard.press("Enter");
  await expect(section).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("list", { name: "Statements in Clarity" })).toBeVisible();
  await expectAccessible(page);
  await expectListedSections(page, 9);

  // The dashboard lists both rounds.
  await page.goto("/dashboard");
  await expect(page.getByText("Round 2")).toBeVisible();
});

test("closing freezes the report, and a reopen moves it on only after 5 more answers", async ({ page }) => {
  const id = await newPulse(page);
  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await addResponses(id, Array.from({ length: 5 }, () => ({ rating: 4, group: null })));

  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed.");
  // A late change to the database doesn't move a report already shown.
  await addResponses(id, [{ rating: 1, group: null }]);
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByTestId("results-frozen")).toContainText("Results frozen on");
  await expect(page.getByTestId("report-summary")).toContainText("5 people");
  await expect(page.getByTestId("results-limits")).toContainText("haven't been validated");
  await expectAccessible(page);

  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Reopen" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByTestId("report-summary")).toContainText("5 people");
  await expect(page.getByTestId("results-frozen")).toHaveCount(0);
  await addResponses(id, Array.from({ length: 4 }, () => ({ rating: 1, group: null })));
  await page.reload();
  await expect(page.getByTestId("report-summary")).toContainText("10 people");
});

test("results download as slides once 5 people have answered", async ({ page }) => {
  const id = await newPulse(page);
  await addResponses(id, Array(4).fill({ rating: 4, group: null }));
  expect((await page.request.get(`/dashboard/slides/results/${id}`)).status()).toBe(404);

  await addResponses(id, [{ rating: 3, group: null }]);
  // On a small phone the dial keeps its size beside the two buttons.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/dashboard/assessments/${id}/results`);
  expect((await page.getByRole("img", { name: /^Overall score/ }).boundingBox())!.width).toBeGreaterThan(140);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // The charts are drawn, at close to the width of the screen.
  const chart = page.locator("[data-slot=chart] .recharts-wrapper").first();
  await expect(chart).toBeVisible();
  expect((await chart.boundingBox())!.width).toBeGreaterThan(150);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download slides" }).click()]);
  expect(download.suggestedFilename()).toBe("spring-pulse.pptx");
  const file = Buffer.concat(await (await download.createReadStream()).toArray());
  // A zip file, as every .pptx is.
  expect(file.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 3, 4]));
  await expectAccessible(page);
});

test("30 responses show which themes move together, in words", async ({ page }) => {
  const id = await newPulse(page);
  await addResponses(id, Array.from({ length: 29 }, (_, n) => ({ rating: 1 + (n % 5), group: null })));
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByTestId("overall-score")).toBeVisible();
  await expect(page.getByTestId("links")).toHaveCount(0);

  await addResponses(id, Array.from({ length: 5 }, (_, n) => ({ rating: 1 + n, group: null })));
  await page.reload();
  const panel = page.getByTestId("links");
  await expect(panel.getByTestId("links-table")).toContainText("Moves closely with it");
  await expect(panel.getByTestId("links-summary")).toContainText("also tended to score");
  await expect(panel.getByTestId("links-caution")).toContainText("doesn’t show that one causes the other");
  const compare = panel.getByLabel("Compare with");
  const other = (await compare.locator("option").allTextContents()).at(-1)!;
  await compare.selectOption({ label: other });
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText(`What moves with ${other}`);
  await expectAccessible(page);
});
