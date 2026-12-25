import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { allText } from "../src/test/unzip";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

/** Open an assessment and add submitted responses straight to the database. */
async function addResponses(assessmentId: string, count: number, group: string) {
  const sql = db();
  try {
    await sql`update assessment set status = 'open' where id = ${assessmentId}`;
    const items = await sql`select id from item where assessment_id = ${assessmentId} and type = 'rating'`;
    for (let n = 0; n < count; n++) {
      const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${assessmentId}, ${group}, current_date) returning id`;
      for (const i of items) await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, 3)`;
    }
  } finally {
    await sql.end();
  }
}

/** Everything in the slides the report page offers, workbooks and notes included. */
async function slidesText(page: Page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download slides" }).click()]);
  expect(download.suggestedFilename()).toBe("new-rota.pptx");
  return allText(Buffer.concat(await (await download.createReadStream()).toArray()));
}

async function newRound(page: Page, changeUrl: string, name: string, label: string) {
  await page.goto(changeUrl);
  await page.getByRole("link", { name: "New assessment for this change" }).click();
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill(name);
  await page.locator("#round-label").fill(label);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  return page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
}

test("a change report keeps the floor, leaves the map out by default and prints", async ({ page }) => {
  await signUp(page, uniqueEmail("change-report"), "Report Co");
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByLabel("Go-live date (optional)").fill("2027-03-01");
  await page.getByRole("button", { name: "Create change" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  const changeUrl = page.url();

  await addResponses(await newRound(page, changeUrl, "Rota baseline", "Baseline"), 6, "Night shift");
  await addResponses(await newRound(page, changeUrl, "Rota mid-point", "Mid-point"), 3, "Night shift");

  await page.goto(`${changeUrl}/stakeholders`);
  await page.locator("#stakeholder-name").fill("Ward manager");
  await page.locator("#stakeholder-notes").fill("Private: worried about cover");
  await page.locator("#stakeholder-influence").selectOption("5");
  await page.locator("#stakeholder-support").selectOption("1");
  await page.getByRole("button", { name: "Add to the map" }).click();
  await expect(page.getByTestId("stakeholder-status")).toHaveText("Ward manager was added to the map.");

  await page.goto(`${changeUrl}/adoption`);
  await page.locator("#measure-name").fill("Shifts swapped in the app");
  await page.locator("#measure-unit").fill("%");
  await page.locator("#measure-target").fill("80");
  await page.getByRole("button", { name: "Add measure" }).click();
  await expect(page.getByTestId("measure-status")).toHaveText("Shifts swapped in the app was added.");
  await page.getByLabel("Date for Shifts swapped in the app").fill("2027-01-31");
  await page.getByLabel("Value for Shifts swapped in the app", { exact: true }).fill("35");
  await page.getByRole("button", { name: "Add value to Shifts swapped in the app" }).click();
  await expect(page.getByTestId("values-table")).toContainText("35%");

  // Save the drafted plan, which has an action naming the stakeholder.
  await page.goto(`${changeUrl}/plan`);
  await expect(page.getByTestId("private-action")).toBeVisible();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("change-plan-status")).toContainText("Plan saved.");

  await page.goto(changeUrl);
  await page.getByRole("link", { name: "Change report" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  await expect(page.getByTestId("report-summary")).toContainText("In the Baseline round, 6 people answered");
  await expect(page.getByTestId("readiness-rounds")).toContainText("Shows at 5 responses (3 so far)");
  await expect(page.getByTestId("step-withheld")).toBeVisible();
  await expect(page.getByTestId("report-areas")).toBeVisible();
  await expect(page.getByTestId("report-stage-launch")).toContainText("Brief managers before their teams");
  await expect(page.getByTestId("plan-left-out")).toHaveText(/1 action about the sponsor or someone on the stakeholder map is left out/);
  await expect(page.getByTestId("report-measure")).toContainText("45% below the target of 80%");
  await expect(page.getByTestId("report-round-dates")).toContainText("Baseline");
  // Private by default: no map, no names, no group names.
  await expect(page.getByTestId("report-map")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Ward manager");
  await expect(page.locator("main")).not.toContainText("Night shift");
  await expectAccessible(page);
  // The slides follow the same rules, and don't say how many answered a hidden round.
  const slides = await slidesText(page);
  expect(slides).toContain("Brief managers before their teams");
  expect(slides).toContain("Under 5 responses");
  for (const leak of ["Ward manager", "Night shift", "3 so far", "worried about cover"]) expect(slides).not.toContain(leak);

  // Turned on, only names and positions appear.
  await page.getByRole("button", { name: "Include the map in the report" }).click();
  await expect(page.getByTestId("report-status")).toHaveText("The stakeholder map is now in this report.");
  await expect(page.getByRole("heading", { name: "Report settings" })).toBeFocused();
  await expect(page.getByTestId("report-stage-prepare")).toContainText("Win support from Ward manager");
  await expect(page.getByTestId("report-map")).toContainText("Ward manager");
  await expect(page.getByTestId("report-map")).toContainText("Focus");
  await expect(page.locator("main")).not.toContainText("worried about cover");
  const withMap = await slidesText(page);
  expect(withMap).toContain("Ward manager");
  expect(withMap).not.toContain("worried about cover");
  await expectAccessible(page);

  // Printing hides the page controls and keeps the report.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Leave the map out of the report" })).toBeHidden();
  await expect(page.getByTestId("report-summary")).toBeVisible();
  const pdf = await page.pdf({ format: "A4" });
  expect(pdf.byteLength).toBeGreaterThan(10_000);
  await page.emulateMedia({ media: "screen" });

  await page.getByRole("button", { name: "Leave the map out of the report" }).click();
  await expect(page.getByTestId("report-status")).toHaveText("The stakeholder map is now left out of this report.");
  await expect(page.getByTestId("report-map")).toHaveCount(0);
});
