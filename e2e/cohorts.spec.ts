import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

/** Raters' answers straight into the tables, as submitted surveys leave them, then the 360 closed. */
async function closeWith(id: string, raters: number, rating: number) {
  const sql = db();
  try {
    await sql`update assessment set status = 'open' where id = ${id}`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (let k = 0; k < raters; k++) {
      const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, 'peer', current_date) returning id`;
      for (const i of items) if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, ${rating})`;
    }
    await sql`update assessment set status = 'closed' where id = ${id}`;
  } finally {
    await sql.end();
  }
}

test("a cohort rolls up 5 people's 360s without showing anyone's own scores", async ({ page }) => {
  await signUp(page, uniqueEmail("cohort"), "Cohort Co");
  const tag = Date.now().toString(36);
  const names = ["Ana Diaz", "Ben Okafor", "Cleo Park", "Dev Shah", "Eli Moss"];
  for (const name of names) {
    await page.goto("/dashboard/people");
    await page.locator("#person-name").fill(name);
    await page.locator("#person-email").fill(`${name.split(" ")[0].toLowerCase()}-${tag}@cohort.test`);
    await page.getByRole("button", { name: "Add person" }).click();
    await expect(page.getByTestId("person-status")).toHaveText(`${name} was added.`);
  }
  let last = "";
  for (const [n, name] of names.entries()) {
    await page.goto("/dashboard/feedback/new");
    await page.locator("#start360-person").selectOption({ label: name });
    await page.getByRole("button", { name: "Start the 360" }).click();
    await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
    // The last person's 360 is still open, so no report yet.
    const id = page.url().replace(/\/people$/, "").split("/").pop()!;
    if (n < 4) await closeWith(id, 5, n + 1);
    else last = id;
  }

  await page.goto("/dashboard/feedback");
  await page.getByRole("link", { name: "Cohort roll-ups" }).click();
  await expect(page.getByRole("heading", { name: "360 cohorts", level: 1 })).toBeVisible();
  await expect(page.getByTestId("no-cohorts")).toBeVisible();
  await page.getByRole("button", { name: "Create the cohort" }).click();
  await expect(page.locator("#cohort-name")).toBeFocused();
  await expectAccessible(page);
  await page.locator("#cohort-name").fill("Leadership program");
  for (const name of names) await page.getByLabel(name).check();
  await page.getByRole("button", { name: "Create the cohort" }).click();

  await expect(page.getByRole("heading", { name: "Leadership program", level: 1 })).toBeVisible();
  await expect(page.getByTestId("cohort-too-few")).toContainText("4 people in this cohort have a finished 360 report");
  await expectAccessible(page);

  // A fifth finished 360: the roll-up shows.
  await closeWith(last, 5, 5);
  await page.reload();
  const table = page.getByTestId("cohort-table");
  await expect(table.getByRole("row", { name: /Overall/ })).toContainText("3.00");
  await expect(page.getByTestId("cohort-summary")).toContainText("5 people's latest 360");
  for (const name of names) await expect(page.getByTestId("cohort-rollup")).not.toContainText(name);
  await expect(page.getByTestId("cohort-change-none")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save as PDF" })).toBeVisible();
  await expectAccessible(page);
});
