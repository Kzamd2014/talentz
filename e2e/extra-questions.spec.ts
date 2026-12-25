import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("ask for a recommend score and a choice, answer them, and read only what is safe to show", async ({ page }) => {
  test.setTimeout(60_000);
  await signUp(page, uniqueEmail("extras"), "Extras Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Autumn pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");
  const id = base.split("/").at(-1)!;

  await page.getByRole("button", { name: "Add recommend score" }).click();
  const recommend = page.getByRole("group", { name: /^Recommend question 1/ }).getByLabel("Question", { exact: true });
  await expect(recommend).toBeFocused();
  await expect(recommend).toHaveValue(/^How likely/);
  await page.getByRole("button", { name: "Add choice question" }).click();
  const pickOne = page.getByRole("group", { name: /^Choice question 2/ }).getByLabel("Question", { exact: true });
  await expect(pickOne).toBeFocused();
  await pickOne.fill("What would help you most?");
  await page.getByRole("textbox", { name: "Choice 1" }).fill("More time");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Choice question 2: one of the choices is empty.")).toBeVisible();
  await page.getByRole("textbox", { name: "Choice 2" }).fill("Better tools");
  await page.getByRole("button", { name: "Add choice", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Choice 3" })).toBeFocused();
  await page.getByRole("textbox", { name: "Choice 3" }).fill("Clearer plans");
  await expectAccessible(page);
  // Moving and removing keeps keyboard focus on the same question or choice, and says what happened.
  await page.getByRole("button", { name: "Move question 2 up" }).press("Enter");
  await expect(page.locator(":focus")).toHaveAccessibleName("Move question 1 down");
  await expect(page.getByText("Question 2 moved to 1 of 2.")).toBeAttached();
  await page.keyboard.press("Enter");
  await expect(page.locator(":focus")).toHaveAccessibleName("Move question 2 up");
  await page.getByRole("button", { name: "Move choice 3 up" }).press("Enter");
  await expect(page.locator(":focus")).toHaveAccessibleName("Move choice 2 up");
  await page.getByRole("button", { name: "Remove choice 1" }).press("Enter");
  const first = page.getByRole("textbox", { name: "Choice 1" });
  await expect(first).toBeFocused();
  await expect(first).toHaveValue("Clearer plans");
  await page.getByRole("button", { name: "Add choice", exact: true }).click();
  const third = page.getByRole("textbox", { name: "Choice 3" });
  await expect(third).toBeFocused();
  await third.fill("More time");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();

  const person = uniqueEmail("answers");
  await page.goto(`${base}/people`);
  await page.getByLabel("Paste email addresses").fill(person);
  await page.getByRole("button", { name: "Add people" }).click();
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByTestId("next-step")).toBeVisible();
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Open.");
  await page.getByRole("link", { name: "People and links" }).click();
  await page.getByRole("button", { name: /Email links to/ }).click();
  await expect(page.getByTestId("send-summary")).toBeVisible();

  // On a narrow phone.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(await getLinkFromEmail(person, /https?:\/\/\S+\/s\/[A-Za-z0-9_-]{43}/));
  const questions = page.locator("form fieldset");
  const total = await questions.count();
  for (let n = 0; n < total - 2; n++) await questions.nth(n).getByRole("radio", { name: "Agree", exact: true }).check();
  await expect(page.getByTestId("answered-count")).toHaveText(`${total - 2} of ${total} questions answered`);
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.locator("#survey-error")).toContainText("Please answer 2 more questions");
  await expectAccessible(page);
  const score = page.getByRole("group", { name: /^How likely/ });
  await score.getByRole("radio", { name: /^0 ?, Not at all likely$/ }).check();
  await page.keyboard.press("ArrowRight");
  await expect(score.getByRole("radio", { name: "1", exact: true })).toBeChecked();
  await page.getByRole("group", { name: "What would help you most?" }).getByRole("radio", { name: "Prefer not to say" }).check();
  // Tabbing never leaves the field with focus behind the bar at the bottom.
  await page.locator("form fieldset").first().getByRole("radio").nth(3).focus();
  for (let n = 0; n < total; n++) {
    const covered = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="answered-count"]')!.parentElement!.parentElement!.getBoundingClientRect();
      const field = document.activeElement!;
      return !field.closest("form") || field.closest("button") ? 0 : Math.max(0, field.getBoundingClientRect().bottom - bar.top);
    });
    expect(covered, `Tab stop ${n + 1}`).toBe(0);
    await page.keyboard.press("Tab");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.getByTestId("survey-thanks")).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });

  // 24 more people, straight to the database: 10 and 9 pick the first two choices, 2 the last, 3 say nothing.
  const sql = db();
  try {
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (let n = 0; n < 24; n++) {
      const [r] = await sql`insert into response (assessment_id, submitted_on) values (${id}, current_date) returning id`;
      for (const i of items) {
        if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, 4)`;
        if (i.type === "recommend") await sql`insert into answer (response_id, item_id, choice) values (${r.id}, ${i.id}, ${n < 12 ? 10 : n < 18 ? 8 : 4})`;
        if (i.type === "choice" && n < 21) await sql`insert into answer (response_id, item_id, choice) values (${r.id}, ${i.id}, ${n < 10 ? 2 : n < 19 ? 0 : 1})`;
      }
    }
  } finally {
    await sql.end();
  }

  await page.goto(`${base}/results`);
  const extras = page.getByTestId("extra-results");
  await expect(extras.getByText("Shown when the survey closes.", { exact: false })).toHaveCount(2);
  await page.goto(base);
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed");
  await page.goto(`${base}/results`);
  await expect(extras).toContainText("+20");
  await expect(extras).toContainText("12 of 25 (48%)");
  const pick = extras.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "What would help you most?" }) });
  await expect(pick).toContainText("10 of 25 (40%)");
  await expect(pick).toContainText("Better toolsNot shown");
  await expectAccessible(page);
});
