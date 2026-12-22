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

test("the fairness check compares groups of 5 or more, combines small ones, waits for the review to close and names no one", async ({ page }) => {
  const owner = uniqueEmail("fair-check");
  await signUp(page, owner, "Fair Check Co");
  const tag = Date.now().toString(36);
  let reviewId = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [ops] = await sql`insert into team (org_id, name) values (${orgId}, 'Ops') returning id`;
    const [sales] = await sql`insert into team (org_id, name) values (${orgId}, 'Sales') returning id`;
    const [field] = await sql`insert into fairness_field (org_id, name, choices) values (${orgId}, 'Age band', ${sql.json(["Under 40", "40 and over"])}) returning id`;
    const [review] = await sql`insert into talent_review (org_id, name, review_on) values (${orgId}, 'Year-end', '2026-12-01') returning id`;
    reviewId = review.id;
    await sql`insert into talent_review_team (review_id, team_id) values (${review.id}, ${ops.id}), (${review.id}, ${sales.id})`;
    for (let i = 0; i < 12; i++) {
      const teamId = i < 7 ? ops.id : sales.id;
      const level = i < 6 ? "Senior" : i < 10 ? "Junior" : null;
      const [p] = await sql`insert into person (org_id, name, email, code, team_id, level) values (${orgId}, ${`Fair Person ${i}`}, ${`fp${i}-${tag}@fair.test`}, ${`F-${tag}-${i}`}, ${teamId}, ${level}) returning id`;
      await sql`insert into talent_placement (review_id, person_id, team_id, performance, potential) values (${review.id}, ${p.id}, ${teamId}, ${i % 2 === 0 ? "high" : "medium"}, ${i < 6 ? "high" : "medium"})`;
      if (i < 11) await sql`insert into fairness_value (field_id, person_id, value) values (${field.id}, ${p.id}, ${i < 5 ? "Under 40" : "40 and over"})`;
    }
  } finally {
    await sql.end();
  }

  // While the review is open, nothing is shown: one move would change the figures.
  await page.goto(`/dashboard/reviews/${reviewId}`);
  await page.getByRole("link", { name: "Fairness check" }).click();
  await expect(page.getByRole("heading", { name: "Fairness check: Year-end", level: 1 })).toBeVisible();
  await expect(page.getByTestId("fairness-open")).toContainText("ready when this review closes");
  await expect(page.getByTestId("fairness-grouping")).toHaveCount(0);
  await expectAccessible(page);

  const close = db();
  try {
    await close`update talent_review set status = 'closed', closed_at = now() where id = ${reviewId}`;
  } finally {
    await close.end();
  }
  await page.goto(`/dashboard/reviews/${reviewId}/fairness`);
  await expect(page.getByTestId("fairness-overall")).toContainText("Across all 12 placed people: 50% high potential, 50% high performance.");
  await expect(page.getByTestId("fairness-hidden")).toContainText("Not broken down: named successors.");
  const team = page.getByRole("region", { name: "By team" });
  await expect(team.getByRole("rowheader", { name: "Ops" })).toBeVisible();
  // Nobody in Sales is high potential, so high potential isn't broken down by team (0% would say so of each of them).
  await expect(team.getByRole("row", { name: /Ops/ })).toContainText("57%");
  await expect(team.getByRole("row", { name: /Ops/ })).not.toContainText("86%");
  await expect(team.getByRole("columnheader", { name: "Named successors" })).toHaveCount(0);
  const level = page.getByRole("region", { name: "By level" });
  await expect(level.getByRole("rowheader", { name: "Other (smaller groups combined)" })).toBeVisible();
  await expect(level.getByRole("rowheader", { name: "Junior" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "By location" })).toContainText("No locations are recorded");
  await expect(page.getByRole("region", { name: "By Age band" }).getByRole("rowheader", { name: "40 and over" })).toBeVisible();
  // Earlier pages stay cached in the DOM, so check the check's own sections.
  for (const section of await page.getByTestId("fairness-grouping").all()) await expect(section).not.toContainText("Fair Person");
  await expectAccessible(page);
  // A printable summary for the meeting, with no share link.
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  await expect(page.getByRole("link", { name: /share/i })).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("print-note")).toContainText("For the meeting only: it has no share link.");
  await expect(page.getByRole("link", { name: "Back to Year-end" })).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(page.getByTestId("print-note")).toBeHidden();
  // On a narrow screen the tables scroll inside a box that can take keyboard focus.
  await page.setViewportSize({ width: 320, height: 800 });
  await expectAccessible(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/dashboard/settings");
  await expect(page.locator("main")).toContainText("looked at the fairness check for the talent review");
});

test("a review with too few placed people shows nothing to compare, and managers can't open the check", async ({ page, browser }) => {
  const owner = uniqueEmail("fair-empty");
  const manager = uniqueEmail("fair-empty-manager");
  await signUp(page, owner, "Fair Empty Co");
  let reviewId = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${crypto.randomUUID()}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [review] = await sql`insert into talent_review (org_id, name, review_on, status, closed_at) values (${orgId}, 'Pilot', '2026-06-01', 'closed', now()) returning id`;
    reviewId = review.id;
  } finally {
    await sql.end();
  }
  await page.goto(`/dashboard/reviews/${reviewId}/fairness`);
  await expect(page.getByTestId("fairness-empty")).toContainText("Nothing can be compared for this review.");
  await expectAccessible(page);

  const them = await (await browser.newContext()).newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.goto(`/dashboard/reviews/${reviewId}/fairness`);
  await expect(them).not.toHaveURL(/fairness/);
  await expect(them.getByRole("heading", { name: /Fairness check/ })).toHaveCount(0);
});
