import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { expectListedSections, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("a practitioner builds a development plan, closes it and reopens it", async ({ page }) => {
  await signUp(page, uniqueEmail("plans"), "Plans Co");

  // A person to plan with.
  await page.getByRole("link", { name: "People", exact: true }).click();
  await expect(page.getByRole("heading", { name: "People and teams" })).toBeVisible();
  await page.locator("#person-name").fill("Robin Vale");
  await page.locator("#person-email").fill("robin@plans.test");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Robin Vale was added.");
  await page.getByRole("link", { name: "Edit Robin Vale" }).click();
  await expect(page.getByRole("heading", { name: "Edit Robin Vale" })).toBeVisible();
  await expectAccessible(page);

  // Start a plan: a missing title is refused, then it opens.
  await page.locator("#new-plan-title").fill("");
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page.locator("#new-plan-title-error")).toHaveText("Give the plan a title.");
  await expect(page.locator("#new-plan-title")).toBeFocused();
  await page.locator("#new-plan-title").fill("Growth plan");
  await page.locator("#new-plan-reviewOn").fill("2027-03-31");
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page.getByRole("heading", { name: "Growth plan: Robin Vale" })).toBeVisible();
  await expect(page.getByTestId("plan-summary")).toContainText("Review on Mar 31, 2027");
  await expectAccessible(page);

  // A goal from a bundled set, and one of their own.
  const firstCompetency = await page.locator("#new-goal-competency optgroup option").first().textContent();
  await page.locator("#new-goal-competency").selectOption({ label: firstCompetency! });
  await page.locator("#new-goal-currentLevel").selectOption("2");
  await page.locator("#new-goal-targetLevel").selectOption("4");
  await page.locator("#new-goal-why").fill("Leads a new team from March.");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByTestId("new-goal-status")).toHaveText(`${firstCompetency} was added.`);
  await expect(page.getByTestId("goal").first()).toContainText("Now 2 · Aim 4 · Gap −2.00");

  await page.locator("#new-goal-competency").selectOption("own");
  await page.locator("#new-goal-customCompetency").fill("Negotiation");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.locator("#new-goal-currentLevel-error")).toHaveText("Choose where they are now, from 1 to 5.");
  await expect(page.locator("#new-goal-currentLevel")).toBeFocused();
  await page.locator("#new-goal-currentLevel").selectOption("3");
  await page.locator("#new-goal-targetLevel").selectOption("3");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByTestId("goal")).toHaveCount(2);
  await expect(page.getByTestId("goal").nth(1)).toContainText("Gap On target");
  // The form is ready for the next goal: no leftover "your own" box.
  await expect(page.locator("#new-goal-competency")).toHaveValue("");
  await expect(page.locator("#new-goal-customCompetency")).toHaveCount(0);
  // Typing nothing in "your own" puts focus on that box.
  await page.locator("#new-goal-competency").selectOption("own");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.locator("#new-goal-customCompetency")).toBeFocused();
  await expect(page.locator("#new-goal-customCompetency-error")).toHaveText("Choose a competency, or type your own.");

  // An action on the first goal, then mark it done.
  const first = page.getByTestId("goal").first();
  await first.getByText("Add an action").click();
  await first.getByLabel("Action", { exact: true }).fill("Shadow a senior lead in two client meetings");
  await first.getByLabel("Type of action").selectOption({ label: "With other people" });
  await first.getByLabel("Due date (optional)").fill("2027-02-01");
  await first.getByRole("button", { name: "Add action" }).click();
  await expect(first.getByTestId("action")).toContainText("With other people · Not started · Due Feb 1, 2027");
  const act = first.getByTestId("action");
  await act.getByText("Change").click();
  await act.getByLabel("Status").selectOption({ label: "Done" });
  await act.getByRole("button", { name: "Save action" }).click();
  await expect(act).toContainText("With other people · Done");
  await expectAccessible(page);

  // A second action, removed with the keyboard: focus lands on the goal's actions and it is announced.
  // "Add an action" is still open from before.
  await first.locator("[id^=new-action-][id$=-text]").fill("Read a book on coaching");
  await first.locator("[id^=new-action-][id$=-kind]").selectOption({ label: "Learning" });
  await first.getByRole("button", { name: /^Add action/ }).click();
  await expect(first.getByTestId("action")).toHaveCount(2);
  const second = first.getByTestId("action").nth(1);
  await second.getByText("Change").click();
  await second.getByRole("button", { name: /^Remove action/ }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await expect(second.getByRole("button", { name: "Yes, remove it" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first.getByTestId("action")).toHaveCount(1);
  await expect(page.getByTestId("plan-live")).toHaveText("Action removed.");
  await expect(first.getByRole("heading", { name: /^Actions/ })).toBeFocused();

  // Close: nothing can be changed. Reopen: it can again.
  await page.getByRole("button", { name: "Close this plan" }).click();
  await expect(page.getByTestId("plan-closed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add goal" })).toHaveCount(0);
  await expect(page.getByTestId("plan-summary")).toContainText("Closed on");
  await expect(page.getByTestId("plan-status-message")).toHaveText("Plan closed. Reopen it to make changes.");
  await expectAccessible(page);
  await expectListedSections(page, 6);
  await page.getByRole("button", { name: "Reopen this plan" }).click();
  await expect(page.getByTestId("plan-closed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add goal" })).toBeVisible();

  // The plans list shows it; deleting it goes back there.
  await page.getByRole("link", { name: "Plans", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Development plans" })).toBeVisible();
  await expect(page.getByTestId("plans-table")).toContainText("Robin Vale");
  await expectAccessible(page);
  await page.getByRole("link", { name: "Growth plan for Robin Vale" }).click();
  await expect(page.getByRole("heading", { name: "Growth plan: Robin Vale" })).toBeVisible();
  await page.getByRole("button", { name: "Delete plan" }).click();
  await page.getByRole("button", { name: "Yes, delete the plan" }).click();
  await expect(page.getByTestId("plans-done")).toHaveText("Plan deleted.");
  await expect(page.getByTestId("no-plans")).toBeVisible();
});

test("the person opens their own plan from a private link, after reading who can see it", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("plan-link"), "Link Co");
  const robin = uniqueEmail("robin");

  await page.getByRole("link", { name: "People", exact: true }).click();
  await expect(page.getByRole("heading", { name: "People and teams" })).toBeVisible();
  await page.locator("#person-name").fill("Robin Vale");
  await page.locator("#person-email").fill(robin);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Robin Vale was added.");
  await page.getByRole("link", { name: "Edit Robin Vale" }).click();
  await expect(page.getByRole("heading", { name: "Edit Robin Vale" })).toBeVisible();
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page.getByRole("heading", { name: "Development plan: Robin Vale" })).toBeVisible();
  await page.locator("#new-goal-competency").selectOption("own");
  await page.locator("#new-goal-customCompetency").fill("Coaching");
  await page.locator("#new-goal-currentLevel").selectOption("2");
  await page.locator("#new-goal-targetLevel").selectOption("4");
  await page.getByRole("button", { name: "Add goal" }).click();
  const goal = page.getByTestId("goal").first();
  await goal.getByText("Add an action").click();
  await goal.locator("[id^=new-action-][id$=-text]").fill("Shadow a senior lead");
  await goal.locator("[id^=new-action-][id$=-kind]").selectOption({ label: "With other people" });
  await goal.getByRole("button", { name: /^Add action/ }).click();
  await expect(goal.getByTestId("action")).toHaveCount(1);
  await expect(page.getByTestId("link-facts")).toContainText("No private link has been made yet.");

  // Email the link; the person opens it with no account, on a phone.
  await page.getByRole("button", { name: "Email the link" }).click();
  await expect(page.getByTestId("plan-link-status")).toHaveText(`A new link was emailed to ${robin}. Any earlier link no longer works.`);
  const link = await getLinkFromEmail(robin, /https?:\/\/\S+\/p\/[A-Za-z0-9_-]{43}/);
  const person = await (await browser.newContext({ viewport: { width: 375, height: 740 } })).newPage();
  await person.goto(link);

  // The notice comes first, and nothing of the plan shows until it is read.
  await expect(person.getByRole("heading", { name: "Before you open your plan" })).toBeVisible();
  await expect(person.getByTestId("plan-notice")).toContainText("not anonymous");
  await expect(person.getByText("Shadow a senior lead")).toHaveCount(0);
  await expectAccessible(person);
  await person.getByRole("button", { name: "I've read this. Open my plan" }).focus();
  await person.keyboard.press("Enter");
  await expect(person.getByRole("heading", { name: "Development plan", level: 1 })).toBeFocused();
  expect(await person.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expectAccessible(person);

  // Their own view, an action done, a note, and sharing turned on.
  await person.getByLabel(/Your own view of where you are now/).selectOption("3");
  await person.getByRole("button", { name: /^Save my view/ }).click();
  await expect(person.getByText("Your view, 3, was saved.")).toBeVisible();
  await person.getByLabel("Shadow a senior lead").focus();
  await person.keyboard.press("Space");
  await expect(person.getByLabel("Shadow a senior lead")).toBeChecked();
  await expect(person.getByText("Marked done.")).toBeVisible();
  await person.getByLabel("Add a note").fill("First client meeting went well.");
  await person.getByRole("button", { name: "Add note" }).click();
  await expect(person.getByTestId("person-notes")).toContainText("You wrote");
  await expect(person.getByTestId("sharing-state")).toHaveText("Not shared with your manager.");
  await person.getByRole("button", { name: "Share with my manager" }).click();
  await expect(person.getByTestId("sharing-status")).toHaveText("Your plan is now shared with your manager.");
  await expect(person.getByTestId("sharing-state")).toHaveText("Shared with your manager.");

  // The practitioner sees their view, the note and the sharing choice, labelled as theirs.
  await page.reload();
  await page.getByRole("button", { name: "Make a link to copy" }).click();
  await expect(page.getByTestId("plan-link-url")).toHaveValue(/\/p\/[A-Za-z0-9_-]{43}$/);
  await expectAccessible(page);
  // That new link replaced the emailed one.
  await person.reload();
  await expect(person.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  await person.goto(await page.getByTestId("plan-link-url").inputValue());
  await expect(person.getByRole("heading", { name: "Development plan", level: 1 })).toBeVisible();
  await expect(page.getByTestId("goal-self").first()).toHaveText("Their own view: 3");
  await expect(page.getByTestId("action").first()).toContainText("Done");
  await expect(page.getByTestId("notes")).toContainText("They wrote");
  await expect(page.getByTestId("link-facts")).toContainText("They read the plan notice and opened their plan on");
  await expect(page.getByTestId("link-facts")).toContainText("They share this plan with their manager");

  // Closing the plan stops the link.
  await page.getByRole("button", { name: "Close this plan" }).click();
  await expect(page.getByTestId("plan-closed")).toBeVisible();
  await person.reload();
  await expect(person.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  await person.context().close();
});

test("check-ins record updated levels, show progress, and the person can print a one-page summary", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("check-ins"), "Check Co");
  await page.getByRole("link", { name: "People", exact: true }).click();
  await expect(page.getByRole("heading", { name: "People and teams" })).toBeVisible();
  await page.locator("#person-name").fill("Sam Ortiz");
  await page.locator("#person-email").fill(uniqueEmail("sam"));
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Sam Ortiz was added.");
  await page.getByRole("link", { name: "Edit Sam Ortiz" }).click();
  await expect(page.getByRole("heading", { name: "Edit Sam Ortiz" })).toBeVisible();
  await page.getByRole("button", { name: "Start plan" }).click();
  await expect(page.getByRole("heading", { name: "Development plan: Sam Ortiz" })).toBeVisible();
  for (const [name, now] of [
    ["Coaching", "2"],
    ["Listening", "3"],
  ]) {
    await page.locator("#new-goal-competency").selectOption("own");
    await page.locator("#new-goal-customCompetency").fill(name);
    await page.locator("#new-goal-currentLevel").selectOption(now);
    await page.locator("#new-goal-targetLevel").selectOption("4");
    await page.getByRole("button", { name: "Add goal" }).click();
    await expect(page.getByTestId("new-goal-status")).toHaveText(`${name} was added.`);
  }
  const goal = page.getByTestId("goal").first();
  await goal.getByText("Add an action").click();
  await goal.locator("[id^=new-action-][id$=-text]").fill("Read a book on coaching");
  await goal.locator("[id^=new-action-][id$=-kind]").selectOption({ label: "Learning" });
  await goal.locator("[id^=new-action-][id$=-dueOn]").fill("2020-01-15");
  await goal.getByRole("button", { name: /^Add action/ }).click();
  await expect(goal.getByTestId("action")).toContainText("Overdue");
  await expect(page.getByTestId("action-counts")).toHaveText("0 of 1 action done. 1 overdue.");
  await expect(page.getByTestId("overdue-actions")).toContainText("Read a book on coaching (Coaching), due Jan 15, 2020");

  // Suggested actions from Talentz's own list (no AI key here); add one.
  await goal.getByRole("button", { name: "Suggest actions for Coaching" }).click();
  const suggested = goal.getByTestId("suggestions");
  await expect(suggested).toBeFocused();
  await expect(goal.getByTestId("suggestions-source")).toHaveText("From Talentz's own list of suggested actions.");
  await expect(suggested.getByTestId("suggestion")).toHaveCount(5);
  await suggested.getByTestId("suggestion").nth(3).getByRole("button", { name: /^Add suggested action 4/ }).click();
  await expect(suggested.getByTestId("suggestion").nth(3)).toContainText("Added");
  await expect(suggested.getByTestId("suggestion").nth(3).getByText("Added")).toBeFocused();
  await expect(goal.locator("[id^=suggest-][id$=-status]")).toContainText("Added \"");
  await expect(goal.getByTestId("action")).toHaveCount(2);
  await expect(goal.getByTestId("action").nth(1)).toContainText("Learning · Not started");
  await expectAccessible(page);
  // Remove it again so the counts below stay the same.
  const extra = goal.getByTestId("action").nth(1);
  await extra.getByText("Change").click();
  await extra.getByRole("button", { name: /^Remove action/ }).click();
  await extra.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(goal.getByTestId("action")).toHaveCount(1);

  // A rhythm sets the next check-in.
  await expect(page.getByTestId("next-check-in")).toHaveText("No check-in rhythm is set, so no reminders are sent.");
  await page.locator("#rhythm-rhythm").selectOption({ label: "Every month" });
  await page.getByRole("button", { name: "Save rhythm" }).click();
  await expect(page.getByTestId("rhythm-status")).toHaveText("Check-in rhythm saved.");
  await expect(page.getByTestId("next-check-in")).toContainText("Every month. Next check-in on");
  await expect(page.getByRole("link", { name: "Add check-in to calendar" })).toBeVisible();

  // A date in the future is refused, with focus on it.
  await page.locator("#check-in-heldOn").fill("2999-01-01");
  await page.getByRole("button", { name: "Record check-in" }).click();
  await expect(page.locator("#check-in-heldOn-error")).toContainText("can't be later than today");
  await expect(page.locator("#check-in-heldOn")).toBeFocused();

  // Two check-ins; the levels start at the latest.
  const today = new Date().toISOString().slice(0, 10);
  const levels = page.locator("[id^=check-in-level-]");
  await expect(levels.first()).toHaveValue("2");
  // A goal left without a level: focus goes to it, and it says why.
  await page.locator("#check-in-heldOn").fill(today);
  await levels.nth(1).selectOption("");
  await page.getByRole("button", { name: "Record check-in" }).click();
  await expect(levels.nth(1)).toBeFocused();
  await expect(levels.nth(1)).toHaveAccessibleDescription("Choose a level from 1 to 5 for every goal.");
  await levels.nth(1).selectOption("3");
  await page.locator("#check-in-heldOn").fill(today);
  await levels.first().selectOption("3");
  await page.locator("#check-in-note").fill("A good first month.");
  await page.getByRole("button", { name: "Record check-in" }).click();
  await expect(page.getByTestId("check-in-status")).toHaveText("Check-in recorded.");
  await expect(page.getByTestId("check-in")).toHaveCount(1);
  await expect(levels.first()).toHaveValue("3");
  await expect(page.locator("#check-in-heldOn")).toHaveValue(today);
  await page.locator("#check-in-note").fill("Recorded by mistake.");
  await page.getByRole("button", { name: "Record check-in" }).click();
  await expect(page.getByTestId("check-in")).toHaveCount(2);
  await expectAccessible(page);

  // Remove the mistake; focus goes back to the heading.
  const mistake = page.getByTestId("check-in").filter({ hasText: "Recorded by mistake." });
  await mistake.getByRole("button", { name: /^Remove check-in/ }).click();
  await mistake.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(page.getByTestId("check-in")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Check-ins", level: 2 })).toBeFocused();

  // Progress: the chart's numbers are in a table too.
  const coaching = page.getByTestId("goal-progress").first();
  await expect(coaching.getByTestId("goal-progress-summary")).toHaveText("Started at 2, now 3, aiming for 4. 1 level to go.");
  await expect(coaching.getByRole("table", { name: "Coaching" }).getByRole("row")).toHaveCount(3);
  await expect(page.getByTestId("goal").first()).toContainText("Started at 2 · Now 3 · Aim 4");

  // In print, the forms drop out and the progress stays.
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#check-in-heldOn")).toBeHidden();
  await expect(page.locator("#rhythm-rhythm")).toBeHidden();
  await expect(coaching).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  // The person sees the check-in and how it's going, and can print a one-page summary.
  await page.getByRole("button", { name: "Make a link to copy" }).click();
  await expect(page.getByTestId("plan-link-url")).toHaveValue(/\/p\/[A-Za-z0-9_-]{43}$/);
  const person = await (await browser.newContext()).newPage();
  await person.goto(await page.getByTestId("plan-link-url").inputValue());
  await person.getByRole("button", { name: "I've read this. Open my plan" }).click();
  await expect(person.getByRole("heading", { name: "Development plan", level: 1 })).toBeVisible();
  await expect(person.getByTestId("person-next-check-in")).toContainText("Your next check-in is on");
  await expect(person.getByRole("link", { name: "Add check-in to calendar" })).toHaveAttribute("href", /^\/calendar\/check-in\.ics\?on=\d{4}-\d\d-\d\d$/);
  await expect(person.getByTestId("person-check-ins")).toContainText("A good first month.");
  await expect(person.getByTestId("person-progress").getByRole("row", { name: /Coaching/ })).toContainText("1 level to go");
  await expect(person.getByTestId("person-goal").first()).toContainText("Past its date");
  await expectAccessible(person);
  await person.setViewportSize({ width: 320, height: 800 });
  expect(await person.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectAccessible(person);
  await person.emulateMedia({ media: "print" });
  await expect(person.getByRole("button", { name: "Print a summary" })).toBeHidden();
  await expect(person.getByRole("link", { name: "Add check-in to calendar" })).toBeHidden();
  await expect(person.getByRole("heading", { name: "Sharing with your manager" })).toBeHidden();
  const pdf = (await person.pdf({ format: "A4" })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page(?!s)/g)).toHaveLength(1);
  await person.context().close();
});
