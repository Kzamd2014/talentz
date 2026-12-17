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

test("a practitioner runs a calibration meeting: moves need a reason, are logged, and managers see others only in the shared view", async ({
  page,
  browser,
}) => {
  const owner = uniqueEmail("cal-owner");
  const manager = uniqueEmail("cal-manager");
  await signUp(page, owner, "Calibration Co");
  const tag = Date.now().toString(36);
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
      await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, ${name}, ${`${name.split(" ")[0].toLowerCase()}-${tag}@cal.test`}, ${code}, ${team})`;
    }
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard/reviews/new");
  await page.locator("#review-name").fill("Calibration review");
  await page.getByLabel(/^Sales/).check();
  await page.getByLabel(/^Ops/).check();
  await page.getByRole("button", { name: "Open the review" }).click();
  await expect(page.getByRole("heading", { name: "Calibration review", level: 1 })).toBeVisible();
  const cy = page.getByRole("form", { name: "Placement for Cy Park" });
  await cy.getByLabel("Performance").selectOption("medium");
  await cy.getByLabel("Potential").selectOption("high");
  await cy.getByLabel("Note (optional)").fill("Ops only note");
  await page.getByRole("button", { name: "Save for Cy Park" }).click();
  await expect(cy.getByRole("status")).toHaveText("Saved.");
  const reviewUrl = page.url();

  await page.getByRole("link", { name: "Run a calibration meeting" }).click();
  await expect(page.getByRole("heading", { name: "Calibration meeting: Calibration review", level: 1 })).toBeVisible();
  await expectAccessible(page);

  // A move without a reason is refused; with keyboard only, a move with a reason is logged.
  const ana = page.getByRole("form", { name: "Move Ana Diaz" });
  await ana.getByLabel("Performance").selectOption("high");
  await ana.getByLabel("Potential").selectOption("medium");
  await page.getByRole("button", { name: "Move Ana Diaz" }).click();
  await expect(ana.getByLabel("Reason for the move")).toBeFocused();
  await expect(ana).toContainText("Give a one-line reason for the move.");
  await expectAccessible(page);
  await ana.getByLabel("Reason for the move").focus();
  await page.keyboard.type("Led the spring launch");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId(/^move-.*-status$/).filter({ hasText: "Moved and logged." })).toBeVisible();
  await expect(page.getByTestId("calibration-log")).toContainText("Led the spring launch");
  await expect(page.getByTestId("calibration-log")).toContainText(owner);
  await expect(page.getByTestId("spread-performance")).toContainText("50%");

  // The spread guide is information only.
  await page.locator("#guide-low").fill("30");
  await page.getByRole("button", { name: "Save the guide" }).click();
  await expect(page.getByTestId("guide-status")).toHaveText("Enter three whole percentages that add up to 100.");
  await expect(page.locator("#guide-low")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#guide-low")).toHaveValue("30");
  await page.locator("#guide-medium").fill("50");
  await page.getByRole("button", { name: "Save the guide" }).click();
  await expect(page.getByTestId("guide-status")).toContainText("Guide saved.");
  await expect(page.getByTestId("spread-performance").getByRole("columnheader", { name: "Guide" })).toBeVisible();

  // The team filter narrows the list.
  await page.getByRole("navigation", { name: "Teams" }).getByRole("link", { name: "Ops" }).click();
  await expect(page.getByRole("heading", { name: "People in Ops" })).toBeVisible();
  await expect(page.getByTestId("calibration-people")).not.toContainText("Ana Diaz");
  await expectAccessible(page);

  // The manager sees only Sales until the shared view is on, then Cy read-only, without the note.
  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.getByTestId("manager-reviews").getByRole("link", { name: "Calibration review" }).click();
  await expect(them.getByRole("heading", { name: "Calibration review", level: 1 })).toBeVisible();
  const managerUrl = them.url();
  await expect(them.getByTestId("manager-placements")).not.toContainText("Cy Park");

  await page.getByRole("button", { name: "Turn on the shared view" }).click();
  await expect(page.getByTestId("shared-view-status")).toContainText("Shared view is on");
  await them.goto(managerUrl);
  await expect(them.getByTestId("shared-view-note")).toBeVisible();
  const list = them.getByTestId("manager-placements");
  await expect(list).toContainText("Cy Park");
  await expect(list).toContainText("Medium performance, High potential");
  await expect(list).not.toContainText("Ops only note");
  await expect(them.getByRole("form", { name: "Placement for Cy Park" })).toHaveCount(0);
  await expect(them.getByRole("form", { name: "Placement for Ana Diaz" })).toBeVisible();
  await expectAccessible(them);
  await theirs.close();

  // The log is on the review page too, and closing isn't blocked by the spread.
  await page.goto(reviewUrl);
  await expect(page.getByTestId("calibration-log")).toContainText("Led the spring launch");
  await page.getByRole("button", { name: "Close the review" }).click();
  await page.getByRole("button", { name: "Close it" }).click();
  await expect(page.getByTestId("review-status")).toContainText("Closed on");
});
