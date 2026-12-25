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

test("a practitioner opens a talent review, a manager proposes for their own people, and it closes as a record", async ({ page, browser }) => {
  const owner = uniqueEmail("rev-owner");
  const manager = uniqueEmail("rev-manager");
  await signUp(page, owner, "Review Co");
  const tag = Date.now().toString(36);

  // Sales (Ana, Ben) with a manager, and Ops (Cy).
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    const [sales] = await sql`insert into team (org_id, name) values (${orgId}, 'Sales') returning id`;
    const [ops] = await sql`insert into team (org_id, name) values (${orgId}, 'Ops') returning id`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${sales.id})`;
    for (const [name, team] of [["Ana Diaz", sales.id], ["Ben Okafor", sales.id], ["Cy Park", ops.id]]) {
      const code = `P-${Math.floor(1000 + Math.random() * 8999)}`;
      await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, ${name}, ${`${name.split(" ")[0].toLowerCase()}-${tag}@rev.test`}, ${code}, ${team})`;
    }
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Talent reviews" }).first().click();
  await expect(page.getByTestId("no-reviews")).toBeVisible();
  await page.getByTestId("new-review").click();
  await expect(page.getByRole("heading", { name: "Open a talent review", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Open the review" }).click();
  await expect(page.locator("#review-name")).toBeFocused();
  await expectAccessible(page);
  await page.locator("#review-name").fill("Mid-year review");
  await page.getByLabel(/^Sales/).check();
  await page.getByLabel(/^Ops/).check();
  await page.getByRole("button", { name: "Open the review" }).click();

  await expect(page.getByRole("heading", { name: "Mid-year review", level: 1 })).toBeVisible();
  await expect(page.getByTestId("review-summary")).toContainText("0 of 3 placed");
  await expect(page.getByRole("link", { name: "Add review date to calendar" })).toBeVisible();
  await expectAccessible(page);
  const review = page.url();
  await page.getByRole("form", { name: "Placement for Cy Park" }).getByLabel("Performance").selectOption("medium");
  await page.getByRole("form", { name: "Placement for Cy Park" }).getByLabel("Potential").selectOption("high");
  await page.getByRole("form", { name: "Placement for Cy Park" }).getByLabel("Note (optional)").fill("Ops only note");
  await page.getByRole("button", { name: "Save for Cy Park" }).click();
  await expect(page.getByRole("form", { name: "Placement for Cy Park" }).getByRole("status")).toHaveText("Saved.");

  // The reviews list with a review on it.
  await page.goto("/dashboard/reviews");
  await expect(page.getByRole("link", { name: "Mid-year review" })).toBeVisible();
  await expectAccessible(page);
  await page.goBack();

  // The Sales manager sees only Ana and Ben, and proposes for Ana.
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await expect(them.getByTestId("manager-reviews")).toBeVisible();
  await expectAccessible(them);
  await them.getByTestId("manager-reviews").getByRole("link", { name: "Mid-year review" }).click();
  await expect(them.getByRole("heading", { name: "Mid-year review", level: 1 })).toBeVisible();
  expect((await them.request.get((await them.getByRole("link", { name: "Add review date to calendar" }).getAttribute("href"))!)).headers()["content-type"]).toContain("text/calendar");
  const list = them.getByTestId("manager-placements");
  await expect(list).toContainText("Ana Diaz");
  await expect(list).toContainText("Ben Okafor");
  await expect(list).not.toContainText("Cy Park");
  await expect(list).not.toContainText("Ops only note");
  await expectAccessible(them);
  const ana = them.getByRole("form", { name: "Placement for Ana Diaz" });
  await ana.getByLabel("Performance").selectOption("high");
  await ana.getByLabel("Potential").selectOption("high");
  await ana.getByLabel("Note (optional)").fill("Ready for a bigger role");
  await them.getByRole("button", { name: "Propose for Ana Diaz" }).click();
  await expect(ana.getByRole("status")).toHaveText("Proposal sent to your people team.");
  await theirs.close();

  // The practitioner uses the proposal, then closes the review.
  await page.goto(review);
  await expect(page.getByText("Manager proposed: High performance, High potential")).toBeVisible();
  await page.getByRole("button", { name: "Use this proposal for Ana Diaz" }).click();
  await expect(page.getByTestId("review-summary")).toContainText("2 of 3 placed");
  await page.getByRole("button", { name: "Close the review" }).click();
  await page.getByRole("button", { name: "Close it" }).click();
  await expect(page.getByTestId("review-status")).toContainText("Closed on");
  await expect(page.getByRole("button", { name: /^Save for/ })).toHaveCount(0);
  await expectAccessible(page);

  // The next review starts from these placements.
  await page.goto("/dashboard/reviews/new");
  await page.locator("#review-name").fill("Year-end review");
  await page.getByLabel(/^Sales/).check();
  await expect(page.locator("#review-from")).toHaveValue(/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Open the review" }).click();
  await expect(page.getByRole("heading", { name: "Year-end review", level: 1 })).toBeVisible();
  await expect(page.getByTestId("review-summary")).toContainText("Started from Mid-year review");
  await expect(page.getByTestId("placements")).toContainText("Last review: High performance, High potential");
});
