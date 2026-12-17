import { createHash, randomBytes } from "node:crypto";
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

test("owners choose whether managers propose and whether people see their own placement", async ({ page, browser }) => {
  const owner = uniqueEmail("talent-owner");
  const manager = uniqueEmail("talent-manager");
  await signUp(page, owner, "Talent Settings Co");
  const tag = Date.now().toString(36);
  const token = randomBytes(32).toString("base64url");
  let openReviewId = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [sales] = await sql`insert into team (org_id, name) values (${orgId}, 'Sales') returning id`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${sales.id})`;
    const [ana] = await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, 'Ana Diaz', ${`ana-${tag}@talent.test`}, ${`P-${Math.floor(1000 + Math.random() * 8999)}`}, ${sales.id}) returning id`;
    const [closed] = await sql`insert into talent_review (org_id, name, review_on, status, closed_at) values (${orgId}, 'Mid-year', '2026-06-01', 'closed', now()) returning id`;
    await sql`insert into talent_placement (review_id, person_id, team_id, performance, potential, note) values (${closed.id}, ${ana.id}, ${sales.id}, 'medium', 'high', 'Secret placement note')`;
    const [open] = await sql`insert into talent_review (org_id, name, review_on) values (${orgId}, 'Year-end', '2026-12-01') returning id`;
    openReviewId = open.id;
    await sql`insert into talent_review_team (review_id, team_id) values (${open.id}, ${sales.id})`;
    await sql`insert into talent_placement (review_id, person_id, team_id, note, proposed_performance, proposed_potential, proposed_note, proposed_by, proposed_at)
      values (${open.id}, ${ana.id}, ${sales.id}, 'Secret open note', 'low', 'low', 'Secret proposal', ${userId}, now())`;
    await sql`insert into dev_plan (org_id, person_id, title, link_token_hash, link_sent_at, link_kind, notice_accepted_at, notice_accepted_via)
      values (${orgId}, ${ana.id}, 'Growth plan', ${createHash("sha256").update(token).digest("hex")}, now(), 'copy', now(), 'copy')`;
  } finally {
    await sql.end();
  }

  // Off by default: the person's page has nothing about placements.
  const personPage = await (await browser.newContext()).newPage();
  await personPage.goto(`/p/${token}`);
  await expect(personPage.getByRole("heading", { name: "Growth plan", level: 1 })).toBeVisible();
  await expect(personPage.getByTestId("person-talent")).toHaveCount(0);
  expect(await personPage.content()).not.toMatch(/Mid-year|Year-end|Secret|Growing fast/);

  // The owner turns proposals off and sharing on.
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("heading", { name: "Talent reviews and succession" })).toBeVisible();
  await page.getByLabel("Managers can propose placements").uncheck();
  await page.getByLabel("People see their own placement on their plan page").check();
  await page.getByRole("button", { name: "Save talent settings" }).click();
  await expect(page.getByTestId("talent-settings-status")).toHaveText("Saved.");
  await expect(page.getByLabel("People see their own placement on their plan page")).toBeChecked();
  await expectAccessible(page);

  await personPage.reload();
  await expect(personPage.getByTestId("person-talent")).toContainText("Growing fast");
  await expect(personPage.getByTestId("person-talent")).toContainText("Mid-year");
  // Nothing else in the page or its payload: no notes, proposals, open reviews or next steps.
  expect(await personPage.content()).not.toMatch(/Secret|Year-end|Focus development on/);
  await expectAccessible(personPage);

  // The manager can no longer propose.
  const them = await (await browser.newContext()).newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.goto(`/manager/reviews/${openReviewId}`);
  await expect(them.getByRole("heading", { name: "Year-end", level: 1 })).toBeVisible();
  await expect(them.getByText("Your people team places everyone in this review.")).toBeVisible();
  await expect(them.getByRole("form", { name: "Placement for Ana Diaz" })).toHaveCount(0);
});
