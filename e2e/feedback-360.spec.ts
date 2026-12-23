import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("a practitioner starts a 360, adds raters, and the person suggests one who is approved", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("p360"), "Feedback Co");
  const tag = Date.now().toString(36);
  const kim = `kim-${tag}@f360.test`;
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(kim);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");

  await page.getByRole("link", { name: "360 feedback", exact: true }).click();
  await expect(page.getByTestId("no-360s")).toBeVisible();
  await expectAccessible(page);
  await page.getByTestId("start-360").click();
  await expect(page.getByRole("heading", { name: "Start a 360" })).toBeVisible();
  await page.getByRole("button", { name: "Start the 360" }).click();
  await expect(page.locator("#start360-person")).toBeFocused();
  await expectAccessible(page);
  await page.locator("#start360-person").selectOption({ label: "Kim Lee" });
  await page.getByRole("button", { name: "Start the 360" }).click();

  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  await expect(page.getByTestId("feedback-intro")).toContainText("Kim Lee");
  await page.locator("#pasted").fill(`sam-${tag}@f360.test, Manager\npat-${tag}@f360.test, Peers\n${kim}, Peer\nash-${tag}@f360.test, Sales`);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toContainText("Added 2 people. 2 not added");
  await expect(page.getByTestId("add-refused")).toContainText("the person the 360 is about");
  await expect(page.getByTestId("add-refused")).toContainText("needs a group");
  await expect(page.getByTestId("rater-group-counts")).toContainText("Manager: 1");
  await expect(page.getByTestId("rater-group-counts")).toContainText("Peers: 1");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Copy a link" }).click();
  const url = (await page.getByTestId("subject-link-url").textContent())!.trim();
  expect(url).toMatch(/\/f\/[A-Za-z0-9_-]{43}$/);

  // The person's own page, with no sign-in.
  const personContext = await browser.newContext();
  const person = await personContext.newPage();
  await person.goto(new URL(url).pathname);
  await expect(person.getByRole("heading", { name: "Your 360 feedback, Kim" })).toBeVisible();
  await expect(person.getByTestId("feedback-notice")).toContainText("at least 5 people");
  await expect(person.getByText(`sam-${tag}`)).toHaveCount(0);
  await expectAccessible(person);
  await person.getByLabel("Their work email").fill(`lee-${tag}@f360.test`);
  await person.getByLabel("How they work with you").selectOption({ label: "Reports to me" });
  await person.getByRole("button", { name: "Suggest" }).click();
  await expect(person.getByTestId("suggest-status")).toContainText("sent to your people team");
  // The form is cleared for the next one, with focus back in the email field.
  await expect(person.getByLabel("Their work email")).toBeFocused();
  await expect(person.getByTestId("my-suggestions")).toContainText(`lee-${tag}@f360.test`);
  await personContext.close();

  await page.reload();
  await expect(page.getByTestId("rater-suggestions")).toContainText(`lee-${tag}@f360.test`);
  await expect(page.getByTestId("rater-suggestions")).toContainText("Not on your people list");
  await expectAccessible(page);
  await page.getByRole("button", { name: `Approve lee-${tag}@f360.test` }).click();
  await expect(page.getByTestId("suggestion-status")).toContainText("Added to the raters.");
  await expect(page.getByTestId("suggestion-status")).toBeFocused();
  await page.reload();
  await expect(page.getByTestId("rater-group-counts")).toContainText("Direct reports: 1");

  await page.goto("/dashboard/feedback");
  await expect(page.getByTestId("feedback-table")).toContainText("Kim Lee");
});

test("a rater answers about the person on a phone, and the person rates themselves", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("r360"), "Rater Co");
  const tag = Date.now().toString(36);
  const sam = `sam-${tag}@r360.test`;
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(`kim-${tag}@r360.test`);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");
  await page.goto("/dashboard/feedback/new");
  await page.locator("#start360-person").selectOption({ label: "Kim Lee" });
  await page.getByRole("button", { name: "Start the 360" }).click();
  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  const base = page.url().replace(/\/people$/, "");

  // The preview shows the statements as raters see them.
  await page.goto(`${base}/preview`);
  await expect(page.getByRole("heading", { name: "Feedback for Kim", level: 1 })).toBeVisible();
  await expect(page.getByText("{name}")).toHaveCount(0);

  await page.goto(`${base}/people`);
  await page.locator("#pasted").fill(`${sam}, Manager`);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("rater-group-counts")).toContainText("Manager: 1");
  await page.goto(base);
  await expect(page.getByTestId("next-step")).toBeVisible();
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await page.goto(`${base}/people`);
  await page.getByRole("button", { name: /Email links to/ }).click();
  await expect(page.getByTestId("send-summary")).toBeVisible();
  const raterLink = await getLinkFromEmail(sam, /https?:\/\/\S+\/s\/[A-Za-z0-9_-]{43}/);
  await page.getByRole("button", { name: "Copy a link" }).click();
  const personUrl = (await page.getByTestId("subject-link-url").textContent())!.trim();

  // The rater, on a phone, with no sign-in.
  const raterContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const rater = await raterContext.newPage();
  await rater.goto(raterLink);
  await expect(rater.getByRole("heading", { name: "Feedback for Kim", level: 1 })).toBeVisible();
  await expect(rater.getByTestId("anonymity-promise")).toContainText("at least 4 other people");
  await expect(rater.getByText("{name}")).toHaveCount(0);
  await expect(rater.getByText(/Kim /).first()).toBeVisible();
  await expectAccessible(rater);
  const statements = rater.locator("form fieldset");
  await statements.first().getByRole("radio").first().focus();
  await rater.keyboard.press("ArrowRight");
  await expect(statements.first().getByRole("radio", { name: "Disagree", exact: true })).toBeChecked();
  const total = await statements.count();
  for (let i = 1; i < total; i++) await statements.nth(i).getByText("Agree", { exact: true }).click();
  await rater.getByRole("button", { name: "Send my answers" }).click();
  await expect(rater.getByTestId("survey-thanks")).toBeVisible();
  await raterContext.close();

  // The person rates themselves on their own page.
  const personContext = await browser.newContext();
  const person = await personContext.newPage();
  await person.goto(new URL(personUrl).pathname);
  const self = person.getByTestId("self-rating");
  await expect(self.getByRole("heading", { name: "Rate yourself" })).toBeVisible();
  await expect(self.locator("textarea")).toHaveCount(0);
  await expectAccessible(person);
  const mine = self.locator("form fieldset");
  await mine.first().getByText("Agree", { exact: true }).click();
  await person.getByRole("button", { name: "Send my ratings" }).click();
  await expect(person.locator("#survey-error")).toContainText("Please rate");
  const count = await mine.count();
  for (let i = 1; i < count; i++) await mine.nth(i).getByText("Agree", { exact: true }).click();
  await person.getByRole("button", { name: "Send my ratings" }).click();
  await expect(person.getByTestId("survey-thanks")).toContainText("your ratings have been sent");
  await person.reload();
  await expect(person.getByTestId("self-rated")).toBeVisible();
  await personContext.close();

  // Results wait for 5 raters, and the person's own ratings wait with them.
  await page.goto(`${base}/results`);
  await expect(page.getByTestId("results-locked")).toContainText("Not enough responses yet");
  await expect(page.getByTestId("locked-count")).toHaveText("1 rater has");
  await expectAccessible(page);
});

test("once closed with 5 raters, the person reads their report, shares it, and the practitioner prints it", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("rep360"), "Report Co");
  const tag = Date.now().toString(36);
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(`kim-${tag}@rep360.test`);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");
  await page.goto("/dashboard/feedback/new");
  await page.locator("#start360-person").selectOption({ label: "Kim Lee" });
  await page.getByRole("button", { name: "Start the 360" }).click();
  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  const base = page.url().replace(/\/people$/, "");
  const id = base.split("/").pop()!;
  await page.getByRole("button", { name: "Copy a link" }).click();
  const personUrl = (await page.getByTestId("subject-link-url").textContent())!.trim();

  // Ten raters' answers, as submitted surveys leave them, and the 360 closed.
  const sql = db();
  try {
    await sql`update assessment set status = 'open' where id = ${id}`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (const [group, rating] of [["peer", 4], ["other", 2]] as const) {
      for (let k = 0; k < 5; k++) {
        const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, ${group}, current_date) returning id`;
        for (const i of items) if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
      }
    }
    await sql`update assessment set status = 'closed' where id = ${id}`;
  } finally {
    await sql.end();
  }

  await page.goto(`${base}/results`);
  await expect(page.getByRole("heading", { name: "360 feedback for Kim Lee", level: 1 })).toBeVisible();
  await expect(page.getByTestId("feedback-table")).toContainText("Peers");
  await expect(page.getByTestId("feedback-table")).toContainText("Other raters");
  await expect(page.getByTestId("feedback-limits")).toContainText("feedback for development");
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeVisible();
  // With no AI key, the summary is Talentz's own wording from the figures.
  await page.getByRole("button", { name: "Draft a summary" }).click();
  await expect(page.getByTestId("summary-draft")).toContainText("Written by Talentz from the figures.");
  await expectAccessible(page);
  await page.getByRole("button", { name: /^Add to plan/ }).first().click();
  await expect(page.getByText("Added to their development plan.")).toBeVisible();

  const personContext = await browser.newContext();
  const person = await personContext.newPage();
  await person.goto(new URL(personUrl).pathname);
  const report = person.getByTestId("your-report");
  await expect(report.getByRole("heading", { name: "Your report" })).toBeVisible();
  await expect(report.getByTestId("feedback-gaps")).toBeVisible();
  await expect(person.getByTestId("report-sharing")).toHaveText("Only you and your people team can see this report.");
  await expectAccessible(person);
  await person.getByRole("button", { name: "Share with my manager" }).click();
  await expect(person.getByTestId("report-sharing")).toHaveText("Your manager can see this report.");
  await person.getByRole("button", { name: /^Add to plan/ }).nth(1).click();
  await expect(person.getByText("Added to your development plan.")).toBeVisible();
  await personContext.close();
});

/** Raters' answers straight into the tables, as submitted surveys leave them, then the 360 closed. */
async function closeWith(id: string, groups: [string, number, number][]) {
  const sql = db();
  try {
    await sql`update assessment set status = 'open' where id = ${id}`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (const [group, n, rating] of groups) {
      for (let k = 0; k < n; k++) {
        const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, ${group}, current_date) returning id`;
        for (const i of items) if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
      }
    }
    await sql`update assessment set status = 'closed' where id = ${id}`;
  } finally {
    await sql.end();
  }
}

test("a 360 runs again with the raters carried over, and its report shows the change", async ({ page }) => {
  await signUp(page, uniqueEmail("rerun360"), "Rerun Co");
  const tag = Date.now().toString(36);
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(`kim-${tag}@rerun360.test`);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");
  await page.goto("/dashboard/feedback/new");
  await page.locator("#start360-person").selectOption({ label: "Kim Lee" });
  await page.getByRole("button", { name: "Start the 360" }).click();
  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  await page.locator("#pasted").fill(`sam-${tag}@rerun360.test, Manager\npat-${tag}@rerun360.test, Peers`);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toContainText("Added 2 people");
  const first = page.url().replace(/\/people$/, "");
  await closeWith(first.split("/").pop()!, [["peer", 5, 3], ["other", 5, 3]]);

  // A goal on the person's plan, from round 1.
  await page.goto(`${first}/results`);
  await expect(page.getByRole("heading", { name: "360 feedback for Kim Lee", level: 1 })).toBeVisible();
  await expect(page.getByTestId("feedback-change")).toHaveCount(0);
  await page.getByRole("button", { name: /^Add to plan/ }).first().click();
  await expect(page.getByText("Added to their development plan.")).toBeVisible();

  await page.goto(first);
  await expect(page.getByRole("heading", { name: "Run it again" })).toBeVisible();
  await expect(page.getByText("The raters are carried over, not sent")).toBeVisible();
  await page.getByRole("button", { name: "Start round 2" }).click();
  await expect(page).not.toHaveURL(new RegExp(`${first}(/|$)`));
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  await expect(page.getByTestId("rater-group-counts")).toContainText("Manager: 1");
  await expect(page.getByTestId("rater-group-counts")).toContainText("Peers: 1");
  const second = page.url().replace(/\/people$/, "");
  await closeWith(second.split("/").pop()!, [["peer", 5, 4], ["other", 5, 3]]);

  await page.goto(`${second}/results`);
  await expect(page.getByRole("heading", { name: "360 feedback for Kim Lee", level: 1 })).toBeVisible();
  const table = page.getByTestId("feedback-change-table");
  await expect(table.getByRole("columnheader", { name: "Peers, change" })).toBeVisible();
  await expect(table.getByRole("row", { name: /Overall/ })).toContainText("+0.50");
  await expect(page.getByTestId("feedback-change-plan")).toContainText("all raters' change");
  await expectAccessible(page);
  await page.getByRole("link", { name: "Open the development plan" }).click();
  await expect(page).toHaveURL(/\/dashboard\/plans\//);
});
