import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 10_000 });
}

test("ask about results with no AI key: figures, links, refusals and phones", async ({ page }) => {
  await signUp(page, uniqueEmail("ask"), "Ask Co");
  await page.getByRole("link", { name: "Ask a question" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask a question");
  await expect(page.getByTestId("ask-empty")).toBeVisible();
  await expectAccessible(page);

  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Spring pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
  const sql = db();
  try {
    const items = await sql`select id from item where assessment_id = ${id} and type = 'rating'`;
    for (const [group, rating] of [["Kitchen", 2], ["Office", 4]] as const)
      for (let n = 0; n < 5; n++) {
        const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, ${group}, current_date) returning id`;
        for (const i of items) await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
      }
    await sql`update assessment set status = 'open' where id = ${id}`;
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard/ask");
  const box = page.locator("#ask-question");
  await expect(box).toBeEnabled();
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.locator("#ask-error")).toHaveText("Type a question first.");
  await expect(box).toBeFocused();

  await page.getByRole("button", { name: "Which groups score lowest, and why?" }).press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: "Which groups score lowest, and why?" })).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).not.toBe("none");
  await expect(page.getByTestId("ask-part")).toContainText("Kitchen is lowest, at 2.00, followed by Office at 4.00.");
  await expectAccessible(page);

  // One person is never answered about. The newest answer comes first.
  await box.fill("How is Priya doing?");
  await box.press("Enter");
  await expect(page.getByTestId("ask-answer")).toHaveCount(2);
  await expect(page.getByTestId("ask-answer").first().getByTestId("ask-refused")).toContainText("never about one person");

  // Nothing scrolls the page sideways on a small phone.
  await page.setViewportSize({ width: 320, height: 700 });
  await box.fill("Which areas are lowest?");
  await box.press("Enter");
  await expect(page.getByTestId("ask-answer")).toHaveCount(3);
  await expect(page.getByTestId("ask-part").first().getByRole("heading")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectAccessible(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("link", { name: /See the group scores/ }).click();
  await expect(page).toHaveURL(new RegExp(`${id}/results#groups-heading`));
  await expect(page.getByTestId("group-table")).toBeVisible();

  // From the results, questions stay on that survey.
  await page.getByRole("link", { name: "Ask a question about these results" }).click();
  await expect(page.getByTestId("ask-about").filter({ visible: true })).toContainText("Asking about Spring pulse");
  await page.getByRole("button", { name: "Which statements are lowest?" }).click();
  await expect(page.getByTestId("ask-part").filter({ visible: true }).first()).toContainText("The lowest statement is");
  await expectAccessible(page);

  // Leaving the survey puts the cursor in the question box.
  await page.getByRole("link", { name: "ask about everything" }).filter({ visible: true }).press("Enter");
  await expect(page).toHaveURL(/\/dashboard\/ask$/);
  await expect(page.getByTestId("ask-about").filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("#ask-question").filter({ visible: true })).toBeFocused();
});
