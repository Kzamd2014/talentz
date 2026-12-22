import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getSignInLink, requestLink, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("the impact dashboard shows an empty state, then headlines, what moved and trends with tables", async ({ page, browser }) => {
  const owner = uniqueEmail("impact");
  await signUp(page, owner, "Impact Co");
  await page.goto("/dashboard/impact");
  await expect(page.getByRole("heading", { name: "Impact", level: 1 })).toBeVisible();
  await expect(page.getByTestId("impact-empty")).toContainText("Impact shows change over time, so it needs at least two rounds of something");
  await expectAccessible(page);

  // Nothing to share or print yet.
  await expect(page.getByTestId("share-panel")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toHaveCount(0);

  let measureId = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [c] = await sql`insert into change (org_id, name, start_date) values (${orgId}, 'New rota', '2026-06-01') returning id`;
    const [m] = await sql`insert into adoption_measure (org_id, change_id, name, unit, target) values (${orgId}, ${c.id}, 'Shifts swapped in the app', '%', 80) returning id`;
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
    measureId = m.id;
    await sql`insert into adoption_value (measure_id, recorded_on, value) values (${m.id}, ${daysAgo(90).toISOString().slice(0, 10)}, 55), (${m.id}, ${daysAgo(30).toISOString().slice(0, 10)}, 72)`;
    await sql`insert into bench_snapshot (org_id, taken_at, roles, ready_now, no_successor) values
      (${orgId}, ${daysAgo(120)}, 6, 2, 3), (${orgId}, ${daysAgo(1)}, 6, 4, 2)`;
  } finally {
    await sql.end();
  }

  await page.reload();
  await expect(page.getByTestId("impact-cards")).toContainText("4 of 6 key roles have a successor ready now");
  await expect(page.getByTestId("impact-cards")).toContainText("Shifts swapped in the app: 72% of the 80% target");
  const moved = page.getByTestId("impact-moved");
  await expect(moved).toContainText("Shifts swapped in the app is at 72% against a target of 80%, up from 55% in");
  await expect(moved).toContainText("4 of 6 key roles have a successor ready now, up from 2 in");
  await expect(moved).toContainText("2 key roles have no successor named yet.");
  await expect(page.getByRole("region", { name: "Figures for Adoption: Shifts swapped in the app" })).toContainText("72%");
  await expect(page.getByTestId("impact-trend").first()).toContainText("by round:");
  await expectAccessible(page);

  // Filtering by the change keeps its figures.
  await page.getByLabel("Change project").selectOption("New rota");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/change=/);
  await expect(page.getByTestId("impact-moved")).toContainText("Shifts swapped in the app");

  // Printable: a print-only note says what is shown.
  await page.goto("/dashboard/impact");
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("print-note")).toContainText("Showing: Last 12 months · All change projects · Everyone");
  await page.emulateMedia({ media: "screen" });

  // A leader link: the figures as they are now.
  const panel = page.getByTestId("share-panel");
  await expect(panel.getByTestId("share-will-show")).toHaveText("This link will show: Last 12 months · All change projects · Everyone.");
  await panel.getByLabel("Who is it for?").fill("Leadership team");
  await panel.getByRole("button", { name: "Make link" }).click();
  const linkBox = panel.getByLabel(/Copy this link now/);
  await expect(linkBox).toBeFocused();
  const url = await linkBox.inputValue();
  expect(url).toMatch(/\/i\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByTestId("share-list")).toContainText("Last 12 months · All change projects · Everyone");
  await expectAccessible(page);

  const leaderContext = await browser.newContext();
  const leader = await leaderContext.newPage();
  const path = new URL(url).pathname;
  await leader.goto(path);
  await expect(leader.getByRole("heading", { name: "Impact over time", level: 1 })).toBeVisible();
  await expect(leader.getByTestId("impact-cards")).toContainText("Shifts swapped in the app: 72% of the 80% target");
  await expect(leader.getByRole("link", { name: /See where this comes from|Open/ })).toHaveCount(0);
  await expectAccessible(leader);

  // A later figure doesn't reach the link.
  const sql2 = db();
  try {
    await sql2`insert into adoption_value (measure_id, recorded_on, value) values (${measureId}, ${new Date().toISOString().slice(0, 10)}, 90)`;
  } finally {
    await sql2.end();
  }
  await leader.reload();
  await expect(leader.getByTestId("impact-cards")).toContainText("72% of the 80% target");
  await expect(leader.getByTestId("impact-cards")).not.toContainText("90%");

  // The practitioner sees the visits, then turns it off.
  await page.reload();
  const row = page.getByTestId("share-list").getByRole("row", { name: /Leadership team/ });
  await expect(row).not.toContainText("Not yet");
  await row.getByRole("button", { name: "Turn off the link for Leadership team" }).click();
  await expect(page.getByTestId("share-list")).toContainText("Turned off");
  await leader.reload();
  await expect(leader.getByRole("heading", { name: "This link isn't available" })).toBeVisible();
  await expect(leader.locator("body")).not.toContainText("Shifts swapped");
  await expectAccessible(leader);
  await leaderContext.close();
});

test("a manager sees their own teams over time, with nothing to compare until a survey is run again", async ({ page, browser }) => {
  const owner = uniqueEmail("impact-owner");
  const manager = uniqueEmail("impact-manager");
  await signUp(page, owner, "Team Impact Co");
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [t] = await sql`insert into team (org_id, name, group_tags) values (${orgId}, ${"Night shift"}, ${["night"]}) returning id`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${t.id})`;
  } finally {
    await sql.end();
  }
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.goto("/manager/impact");
  await expect(them.getByRole("heading", { name: "Your teams over time", level: 1 })).toBeVisible();
  await expect(them.getByTestId("team-impact")).toContainText("Night shift");
  await expect(them.getByTestId("team-impact-empty")).toContainText("Nothing to compare yet.");
  await expectAccessible(them);
  // Managers never reach the practitioner dashboard.
  await them.goto("/dashboard/impact");
  await expect(them).not.toHaveURL(/\/dashboard\/impact/);
  await theirs.close();
});
