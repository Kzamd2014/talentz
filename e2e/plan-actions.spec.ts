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

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("one page shows open and overdue actions, and marking one done keeps", async ({ page }) => {
  const owner = uniqueEmail("actions");
  await signUp(page, owner, "Actions Co");
  await page.goto("/dashboard/actions");
  await expect(page.getByTestId("no-actions")).toBeVisible();
  await expectAccessible(page);

  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [c] = await sql`insert into change (org_id, name, start_date) values (${orgId}, ${"New rota"}, ${inDays(-30)}) returning id`;
    const items = [
      { id: "late", stage: "prepare", title: "Brief the ward leads", owner: "Kim", due: inDays(-4) },
      { id: "soon", stage: "launch", title: "Run a drop-in", due: inDays(5) },
      { id: "none", stage: "sustain", title: "Ask how it went" },
    ];
    await sql`insert into change_plan (change_id, content, generated_by) values (${c.id}, ${sql.json({ items })}, 'template')`;
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard");
  await expect(page.getByTestId("actions-notice")).toContainText("1 action is overdue, and 1 is due in the next 14 days.");
  await expectAccessible(page);
  await page.getByTestId("actions-notice").getByRole("link", { name: "See actions" }).click();
  await expect(page).toHaveURL(/\/dashboard\/actions$/);
  const overdue = page.getByTestId("actions-overdue");
  await expect(overdue).toContainText("Brief the ward leads");
  await expect(overdue).toContainText("Owner: Kim · Was due");
  await expect(page.getByTestId("actions-soon")).toContainText("Run a drop-in");
  await expect(page.getByTestId("actions-no-date")).toContainText("Ask how it went");
  await expectAccessible(page);

  // Done: the count moves, the action keeps its place and focus stays put.
  const status = page.getByLabel("Status of Brief the ward leads, New rota");
  await status.selectOption("done");
  await expect(page.getByTestId("action-status")).toHaveText("“Brief the ward leads” saved: done.");
  await expect(overdue).toContainText("Done today");
  await expect(page.getByTestId("action-counts")).toContainText(/0\s*Overdue|Overdue\s*0/);
  await expectAccessible(page);

  // With no connection the last saved status comes back, and the message names the action.
  await page.context().setOffline(true);
  await status.selectOption("in_progress");
  await status.selectOption("not_started");
  await expect(page.getByTestId("action-status")).toContainText("“Brief the ward leads” wasn't saved.");
  await expect(status).toHaveValue("done");
  await page.context().setOffline(false);

  await page.reload();
  await expect(page.getByTestId("actions-soon")).toBeVisible();
  await expect(overdue).toHaveCount(0);
  await page.getByRole("navigation", { name: "Which actions" }).getByRole("link", { name: "Done" }).click();
  await expect(page.getByTestId("actions-done")).toContainText("Brief the ward leads");
  await expectAccessible(page);

  // Coming back to the page shows a status changed elsewhere meanwhile, not the one chosen here before.
  const views = page.getByRole("navigation", { name: "Which actions" });
  await views.getByRole("link", { name: "Open" }).click();
  const soon = page.getByTestId("actions-soon").getByLabel("Status of Run a drop-in, New rota");
  await soon.selectOption("done");
  await expect(page.getByTestId("action-status").filter({ visible: true })).toHaveText("“Run a drop-in” saved: done.");
  await page.getByTestId("actions-soon").getByRole("link", { name: "New rota plan" }).click();
  await page.getByTestId("stage-launch").getByLabel("Status").selectOption("in_progress");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("change-plan-status")).toContainText("Plan saved.");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Actions", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/actions$/);
  await expect(soon).toHaveValue("in_progress");
  await views.getByRole("link", { name: "Done" }).click();

  // The plan editor shows the same status.
  await page.getByTestId("actions-done").getByRole("link", { name: "New rota plan" }).click();
  await expect(page.getByTestId("stage-prepare").getByLabel("Status")).toHaveValue("done");

  // A planned message is listed beside them, and is only ever done or not.
  const again = db();
  try {
    await again`insert into change_comm (org_id, change_id, kind, audience, title, sender, on_date)
      select org_id, id, 'message', 'Night shift', 'What changes for you', 'Kim', ${inDays(-2)} from change
      where org_id = (select organization_id from "user" where email = ${owner})`;
  } finally {
    await again.end();
  }
  await page.goto("/dashboard/actions");
  await expect(overdue).toContainText("Message for Night shift · From Kim · Was due");
  await expectAccessible(page);
  const message = page.getByLabel("Status of What changes for you for Night shift, New rota");
  await expect(message.getByRole("option")).toHaveText(["Not started", "Done"]);
  await message.selectOption("done");
  await expect(page.getByTestId("action-status")).toHaveText("“What changes for you for Night shift” saved: done.");
  await overdue.getByRole("link", { name: "New rota messages and training" }).click();
  await expect(page.getByTestId("comm")).toContainText("Mark not done");
});
