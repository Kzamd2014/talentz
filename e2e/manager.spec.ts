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

const SECRET = "The night shift is stretched and the workload is too heavy.";

test("a manager sees their own teams' results above the floor, never comments or smaller teams", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const manager = uniqueEmail("manager");
  await signUp(page, owner, "Manager Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Winter pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");

  // Answers: Sales 6, Ops 3, 10 with no group. A manager with the Sales and Ops teams.
  let opsTeam = "";
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (const [tag, n, rating] of [["Sales", 6, 4], ["Ops", 3, 1], [null, 10, 3]] as const) {
      for (let k = 0; k < n; k++) {
        const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, ${tag}, current_date) returning id`;
        for (const i of items) {
          if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
          else await sql`insert into answer (response_id, item_id, comment) values (${r.id}, ${i.id}, ${SECRET})`;
        }
      }
    }
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, '', ${manager}, true, ${orgId}, 'manager')`;
    for (const [name, tag] of [["Sales team", "sales"], ["Ops team", "ops"]]) {
      const [t] = await sql`insert into team (org_id, name, group_tags) values (${orgId}, ${name}, ${[tag]}) returning id`;
      await sql`insert into manager_team (user_id, team_id) values (${userId}, ${t.id})`;
      opsTeam = t.id;
    }
  } finally {
    await sql.end();
  }

  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await expect(them.getByTestId("manager-teams")).toContainText("Ops team");
  await expect(them.getByTestId("manager-teams")).toContainText("Sales team");
  // Nothing while the survey is still open.
  await expect(them.getByTestId("manager-surveys")).toHaveCount(0);
  await them.goto(`/manager/results/${id}`);
  await expect(them.getByTestId("results-not-enough")).toBeVisible();
  await expect(them.locator("main")).not.toContainText("4.00");
  await expectAccessible(them);

  await page.goto(`/dashboard/assessments/${id}`);
  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed");

  await them.goto("/manager");
  await expect(them.getByTestId("manager-surveys")).toBeVisible();
  await expectAccessible(them);

  await them.getByTestId("manager-surveys").getByRole("link", { name: /Winter pulse/ }).click();
  await expect(them).toHaveURL(new RegExp(`/manager/results/${id}$`));
  await expect(them.getByRole("heading", { level: 1, name: "Winter pulse" })).toBeVisible();
  const sales = them.getByTestId("team-result").filter({ has: them.getByRole("heading", { name: "Sales team" }) });
  const ops = them.getByTestId("team-result").filter({ has: them.getByRole("heading", { name: "Ops team" }) });
  await expect(sales.getByTestId("team-overall")).toContainText("4.00");
  await expect(them.getByTestId("results-limits")).toContainText("not benchmarks");
  await expect(sales.getByTestId("team-themes")).toContainText("Workload and time");
  await expect(sales.getByRole("cell", { name: /below|above|On target|No target/ }).first()).toBeVisible();
  await expect(ops.getByTestId("team-not-enough")).toHaveText("Not enough responses yet.");
  await expect(them.locator("main")).not.toContainText("night shift");
  await expect(them.locator("main")).not.toContainText("1.00");
  await expectAccessible(them);

  // The talk guide: what to say and ask, with no scores, and only for a team that is shown.
  await expect(ops.getByRole("link", { name: /short guide to print/ })).toHaveCount(0);
  await sales.getByRole("link", { name: /short guide to print/ }).click();
  await expect(them.getByRole("heading", { level: 1, name: "Talk guide for Sales team" })).toBeVisible();
  await expect(them.getByTestId("guide-say").getByRole("listitem")).toHaveCount(3);
  await expect(them.getByTestId("guide-ask")).toContainText("Several people wrote about workload and time");
  // Loaded afresh, so the page just left isn't kept hidden in this one.
  await them.reload();
  await expect(them.getByTestId("guide-say")).toBeVisible();
  for (const hidden of ["4.00", "night shift", "Ops team"]) await expect(them.locator("main")).not.toContainText(hidden);
  await expectAccessible(them);
  const guide = them.url();
  await them.goto(guide.replace(/[0-9a-f-]{36}$/, opsTeam));
  await expect(them.getByText("This page could not be found.").or(them.getByRole("heading", { name: /find/ })).first()).toBeVisible();
  await expect(them.locator("main")).not.toContainText("Three things to say");

  // The action they agree is saved, and followed from both sides.
  await them.goto(guide);
  await them.getByRole("button", { name: "Save this action" }).click();
  await expect(them.getByText("Write what your team agreed to do.")).toBeVisible();
  await them.getByLabel("What we will do").fill("Share the rota two weeks ahead");
  await them.getByLabel("When we will check back (optional)").fill("2027-02-01");
  await them.getByRole("button", { name: "Save this action" }).click();
  await expect(them.getByTestId("agree-status")).toContainText("Saved.");
  // A half-typed date is refused, a lost connection keeps the text, and typing clears the old message.
  const checkBack = them.getByLabel("When we will check back (optional)");
  await checkBack.fill("");
  await checkBack.press("0");
  await checkBack.press("2");
  await them.getByRole("button", { name: "Save changes" }).click();
  await expect(them.getByText("Finish the date, or clear it.")).toBeVisible();
  await expect(checkBack).toBeFocused();
  await checkBack.fill("2027-02-08");
  await expect(them.getByTestId("agree-status")).toHaveText("");
  await them.context().setOffline(true);
  await them.getByRole("button", { name: "Save changes" }).click();
  await expect(them.getByTestId("agree-status")).toContainText("nothing was saved");
  await expect(them.getByLabel("What we will do")).toHaveValue("Share the rota two weeks ahead");
  await them.context().setOffline(false);
  await them.getByRole("button", { name: "Save changes" }).click();
  await expect(them.getByTestId("agree-status")).toContainText("Saved.");
  await expectAccessible(them);
  await them.goto("/manager");
  const agreed = them.getByTestId("manager-actions").getByLabel(/^Status of Share the rota two weeks ahead/);
  await agreed.selectOption("in_progress");
  await expect(them.getByTestId("action-status")).toContainText("saved: in progress");
  await page.goto("/dashboard/actions");
  const row = page.getByRole("listitem").filter({ hasText: "Share the rota two weeks ahead" });
  await expect(row).toContainText("Owner: Manager of Sales team");
  await expect(row.getByLabel(/^Status of/)).toHaveValue("in_progress");
  await expectAccessible(page);
  await them.goto(guide);
  await them.getByRole("button", { name: "Remove this action" }).click();
  await them.getByRole("button", { name: "Remove it" }).click();
  await expect(them.getByLabel("What we will do")).toBeFocused();
  await expect(them.getByLabel("What we will do")).toHaveValue("");
  await page.reload();
  await expect(page.getByText("Share the rota two weeks ahead")).toHaveCount(0);
  await them.goto(`/manager/results/${id}`);

  // Back to the list, by keyboard-reachable link.
  await them.getByRole("link", { name: "Your teams" }).click();
  await expect(them).toHaveURL(/\/manager$/);
  await theirs.close();
});

test("a manager sees a change affecting their team: readiness, adoption and their own actions, never the stakeholder map", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const manager = uniqueEmail("manager");
  await signUp(page, owner, "Rota Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Rota readiness");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];

  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [c] = await sql`insert into change (org_id, name, start_date) values (${orgId}, ${"New rota"}, ${"2027-01-10"}) returning id`;
    await sql`update assessment set status = 'closed', change_id = ${c.id}, round_label = ${"Baseline"} where id = ${id}`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (const [tag, n, rating] of [["Wards", 6, 4], [null, 10, 3]] as const) {
      for (let k = 0; k < n; k++) {
        const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, ${tag}, current_date) returning id`;
        for (const i of items) {
          if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
        }
      }
    }
    await sql`insert into stakeholder (org_id, change_id, name, influence, support, code) values (${orgId}, ${c.id}, ${"Morgan Hale"}, 5, 1, ${`S-${id.slice(0, 6)}`})`;
    const content = {
      items: [
        { stage: "prepare", title: "Brief the ward leads", owner: "Riley Park", due: "Week 1" },
        { stage: "launch", title: "Check in with Morgan Hale", owner: "Riley Park" },
      ],
    };
    await sql`insert into change_plan (change_id, content, generated_by) values (${c.id}, ${sql.json(content)}, 'template')`;
    const [m] = await sql`insert into adoption_measure (org_id, change_id, name, unit, target) values (${orgId}, ${c.id}, ${"Shifts on the new rota"}, ${"%"}, 90) returning id`;
    await sql`insert into adoption_value (measure_id, recorded_on, value) values (${m.id}, ${"2027-02-01"}, 40), (${m.id}, ${"2027-03-01"}, 75)`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, ${"Riley Park"}, ${manager}, true, ${orgId}, 'manager')`;
    const [t] = await sql`insert into team (org_id, name, group_tags) values (${orgId}, ${"Wards"}, ${["wards"]}) returning id`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${t.id})`;
  } finally {
    await sql.end();
  }

  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await them.getByTestId("manager-changes").getByRole("link", { name: "New rota" }).click();
  await expect(them.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  await expect(them.getByTestId("team-readiness")).toContainText("Baseline");
  await expect(them.getByTestId("team-readiness")).toContainText("4.00");
  await expect(them.getByTestId("manager-measure")).toContainText("75%");
  await expect(them.getByTestId("manager-stage-prepare")).toContainText("Brief the ward leads");
  // They set the status of their own action, and it is off their list of open actions once done.
  await them.getByTestId("manager-stage-prepare").getByLabel("Status of Brief the ward leads, New rota").selectOption("in_progress");
  await expect(them.getByTestId("action-status").filter({ visible: true })).toHaveText("“Brief the ward leads” saved: in progress.");
  await expectAccessible(them);
  await them.goto("/manager");
  const mine = them.getByTestId("manager-actions");
  await expect(mine).toContainText("When: Week 1");
  await expect(mine).not.toContainText("Morgan");
  await expectAccessible(them);
  await mine.getByLabel("Status of Brief the ward leads, New rota").selectOption("done");
  await expect(them.getByTestId("action-status")).toHaveText("“Brief the ward leads” saved: done.");
  await them.reload();
  await expect(them.getByTestId("manager-changes")).toBeVisible();
  await expect(mine).toHaveCount(0);
  await page.goto("/dashboard/actions?show=done");
  await expect(page.getByTestId("actions-done")).toContainText("Brief the ward leads");
  await them.getByTestId("manager-changes").getByRole("link", { name: "New rota" }).click();
  await expect(them.getByTestId("team-readiness")).toBeVisible();
  await expect(them.locator("main")).not.toContainText("Morgan");
  await expect(them.locator("main")).not.toContainText("Riley Park");
  await expectAccessible(them);
  await theirs.close();
});

test("a manager sees a plan only while it is shared, adds a note and their view of a goal", async ({ page, browser }) => {
  const owner = uniqueEmail("owner");
  const manager = uniqueEmail("manager");
  await signUp(page, owner, "Plans Co");
  const sql = db();
  let planId = "";
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [t] = await sql`insert into team (org_id, name, group_tags) values (${orgId}, ${"Wards"}, ${[]}) returning id`;
    const [p] = await sql`insert into person (org_id, name, email, code, team_id) values (${orgId}, ${"Kim Lee"}, ${uniqueEmail("kim")}, ${`P-${Date.now() % 100000}`}, ${t.id}) returning id`;
    const [plan] = await sql`insert into dev_plan (org_id, person_id, title, notice_accepted_at, notice_accepted_via, shared_with_manager, shared_team_id) values (${orgId}, ${p.id}, ${"Grow as a lead"}, now(), 'copy', true, ${t.id}) returning id`;
    planId = plan.id;
    await sql`insert into dev_goal (plan_id, competency, current_level, target_level) values (${plan.id}, ${"Coaching"}, 2, 4)`;
    await sql`insert into dev_note (plan_id, author, text) values (${plan.id}, 'person', ${"Keen to practise"})`;
    const userId = crypto.randomUUID();
    await sql`insert into "user" (id, name, email, email_verified, organization_id, organization_role) values (${userId}, ${"Riley Park"}, ${manager}, true, ${orgId}, 'manager')`;
    await sql`insert into manager_team (user_id, team_id) values (${userId}, ${t.id})`;
  } finally {
    await sql.end();
  }

  const theirs = await browser.newContext();
  const them = await theirs.newPage();
  await requestLink(them, manager);
  await them.goto(await getSignInLink(manager));
  await expect(them).toHaveURL(/\/manager$/);
  await expectAccessible(them);
  await them.getByTestId("manager-plans").getByRole("link", { name: "Kim Lee: Grow as a lead" }).click();
  await expect(them.getByRole("heading", { level: 1, name: "Grow as a lead" })).toBeVisible();
  await expect(them.getByTestId("manager-notes")).toContainText("They wrote");
  await expectAccessible(them);

  await them.getByLabel(/Your view of where they are now/).selectOption("3");
  await them.getByRole("button", { name: "Save my view on Coaching" }).click();
  await expect(them.locator('[data-testid^="manager-level-"]')).toHaveText("Your view, 3, was saved.");
  await them.getByLabel("Add a check-in note").fill("Good first month");
  await them.getByRole("button", { name: "Add note" }).click();
  await expect(them.getByTestId("manager-note-status")).toHaveText("Your note was added.");
  await expect(them.getByTestId("manager-notes")).toContainText("Good first month");
  await expect(them.getByTestId("manager-notes")).toContainText("You wrote");

  // The person stops sharing: the manager loses access on the next request.
  const sql2 = db();
  try {
    await sql2`update dev_plan set shared_with_manager = false where id = ${planId}`;
  } finally {
    await sql2.end();
  }
  await them.goto(`/manager/plans/${planId}`);
  await expect(them.getByText("This page could not be found.")).toBeVisible();
  await them.goto("/manager");
  await expect(them.getByTestId("manager-plans")).toHaveCount(0);
  await theirs.close();

  // The practitioner sees the manager's view.
  await page.goto(`/dashboard/plans/${planId}`);
  await expect(page.getByTestId("goal-manager")).toHaveText("Their manager's view: 3 of 5");
  await expectAccessible(page);
});
