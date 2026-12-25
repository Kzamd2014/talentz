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

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test("a practitioner sees which group has overlapping changes and close go-lives", async ({ page }) => {
  const owner = uniqueEmail("load-owner");
  await signUp(page, owner, "Load Co");
  await page.goto("/dashboard/changes");
  await page.getByRole("link", { name: "See change load" }).click();
  await expect(page.getByRole("heading", { name: "Change load", level: 1 })).toBeVisible();
  await expect(page.getByTestId("no-load")).toBeVisible();
  await expectAccessible(page);

  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    for (const [n, name] of ["New rota", "New pay system", "Office move", "New scanners"].entries()) {
      const goLive = n === 2 ? null : inDays(n === 3 ? 120 : 40 + n * 10);
      const [c] = await sql`insert into change (org_id, name, start_date, go_live_date) values (${orgId}, ${name}, ${inDays(-20)}, ${goLive}) returning id`;
      if (n !== 2)
        await sql`insert into stakeholder (org_id, change_id, name, "group", influence, support, code) values (${orgId}, ${c.id}, 'Quillon Zebedee', 'Warehouse', 3, 3, ${`S-${1000 + n}`})`;
      if (n === 0) await sql`insert into change_impact (org_id, change_id, "group", sizes) values (${orgId}, ${c.id}, 'Warehouse', ${sql.json({ tasks: 3, tools: 1 })})`;
    }
  } finally {
    await sql.end();
  }

  await page.goto("/dashboard/changes/load");
  await expect(page.getByTestId("overlaps")).toContainText("Warehouse: 3 changes at once");
  await expect(page.getByTestId("overlaps")).toContainText("Total size 3 or more");
  await expect(page.getByTestId("overlaps")).toContainText("New rota (large)");
  await expect(page.getByTestId("overlaps")).toContainText("New pay system (size not recorded)");
  await expect(page.getByTestId("without-size")).toContainText("New pay system: Warehouse");
  await expect(page.getByTestId("load-months").getByRole("row", { name: /Warehouse/ })).toContainText("Size 3+");
  await expect(page.getByTestId("bunches")).toContainText("2 go-lives within 10 days");
  await expect(page.getByTestId("bunches")).toContainText("Affected by more than one of these: Warehouse.");
  await expect(page.getByTestId("load-months").getByRole("row", { name: /Warehouse/ })).toContainText("Live");
  await expect(page.getByTestId("without-groups")).toContainText("Office move");
  await expect(page.getByTestId("without-go-live")).toContainText("Office move");
  await expect(page.locator("main")).not.toContainText("Quillon");
  await expectAccessible(page);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);
});
