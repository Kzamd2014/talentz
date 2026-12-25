import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { encryptSecret } from "../src/lib/ai/crypto";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

// The test keys are made up, so this stops at the provider's address and never reaches it.
test("an owner can start connecting a staff directory, and a forged return is refused", async ({ page }) => {
  await signUp(page, uniqueEmail("connect"), "Connect Co");
  await page.goto("/dashboard/settings");
  await page.getByRole("link", { name: "Open connections" }).click();
  await expect(page.getByRole("heading", { name: "Connections", level: 1 })).toBeVisible();
  await expect(page.getByText("whole staff list, not to chosen departments")).toBeVisible();
  await expectAccessible(page);

  for (const [name, host, scope] of [
    ["Connect Microsoft 365", "login.microsoftonline.com", "https://graph.microsoft.com/User.Read.All offline_access"],
    ["Connect Google Workspace", "accounts.google.com", "https://www.googleapis.com/auth/admin.directory.user.readonly"],
  ]) {
    await page.route(`https://${host}/**`, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Provider</title>" }));
    await page.getByRole("button", { name }).click();
    await page.waitForURL(`https://${host}/**`);
    const asked = new URL(page.url()).searchParams;
    expect(asked.get("scope")).toBe(scope);
    expect(asked.get("redirect_uri")).toMatch(/\/dashboard\/settings\/connections\/callback\/(microsoft|google)$/);
    await page.goto("/dashboard/settings/connections");
  }

  await page.goto("/dashboard/settings/connections/callback/microsoft?state=made-up&code=made-up");
  await expect(page).toHaveURL(/result=expired$/);
  await expect(page.getByTestId("connection-result")).toContainText("Nothing was connected");
  await expectAccessible(page);
});

test("a connected directory can be disconnected, which deletes the saved access", async ({ page }) => {
  // Long and without a hyphen near the start, so the page must wrap it.
  const email = `${"averylongmailboxname".repeat(3)}${uniqueEmail("x")}`;
  await signUp(page, email, "Disconnect Co");
  const sql = db();
  try {
    // Microsoft, so that nothing is sent to the provider on disconnect.
    await sql`insert into directory_connection (org_id, provider, directory_org_id, refresh_token_encrypted, connected_by)
      select organization_id, 'microsoft', 'e2e.onmicrosoft.com', 'not-a-real-key', id from "user" where email = ${email}`;
    await page.goto("/dashboard/settings/connections");
    await expect(page.getByTestId("directory-status")).toHaveText("Connected");
    await expect(page.getByTestId("directory-connected")).toContainText(email);
    await expect(page.locator("body")).not.toContainText("not-a-real-key");
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expectAccessible(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await sql`update directory_connection set status = 'needs_reconnect' where directory_org_id = 'e2e.onmicrosoft.com'`;
    await page.reload();
    await expect(page.getByTestId("directory-status")).toContainText("ended Talentz's access");
    await expectAccessible(page);

    await page.getByRole("button", { name: "Disconnect" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Talentz deletes its access straight away.").first()).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Yes, disconnect" }).click();
    await expect(page.getByRole("button", { name: "Connect Microsoft 365" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Connections", level: 1 })).toBeFocused();
    expect(await sql`select 1 from directory_connection d join "user" u on u.organization_id = d.org_id where u.email = ${email}`).toHaveLength(0);
  } finally {
    await sql.end();
  }
  await page.goto("/dashboard/settings");
  await expect(page.getByTestId("activity-table")).toContainText("disconnected the staff directory from Microsoft 365");
});

test("an owner chooses departments, checks the preview, applies it, and later sees only what changed", async ({ page }) => {
  const email = uniqueEmail("directory");
  await signUp(page, email, "Directory Co");
  await page.goto("/dashboard/settings/connections/people");
  await expect(page.getByTestId("directory-none")).toBeVisible();
  await expectAccessible(page);

  const sql = db();
  const connect = (key: string) =>
    sql`insert into directory_connection (org_id, provider, directory_org_id, refresh_token_encrypted, connected_by)
      select organization_id, 'microsoft', 'e2e.onmicrosoft.com', ${encryptSecret(key)}, id from "user" where email = ${email}
      on conflict (org_id) do update set refresh_token_encrypted = excluded.refresh_token_encrypted`;
  try {
    await connect("e2e-now");
    await page.goto("/dashboard/settings/connections");
    await page.getByRole("link", { name: "Choose departments and bring in people" }).click();
    await expect(page.getByRole("heading", { name: "1. Choose departments" })).toBeVisible();
    await expect(page.getByText("1 guest account")).toBeVisible();
    await expect(page.getByTestId("directory-preview")).toHaveCount(0);
    await expectAccessible(page);

    await page.getByRole("checkbox", { name: /^Wards/ }).focus();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "Save departments and see the preview" }).press("Enter");
    await expect(page.getByRole("heading", { name: "2. Check what will change" })).toBeFocused();
    await expect(page.getByRole("checkbox", { name: "Add 2 people" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Board room/ })).not.toBeChecked();
    await expect(page.locator("body")).not.toContainText("Sam Lee");
    await expectAccessible(page);
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Changes applied" })).toBeFocused();
    await expect(page.getByTestId("directory-done")).toContainText("2 people added");
    await expectAccessible(page);

    // The same directory again: nothing to add or update.
    await page.getByRole("button", { name: "Check again" }).click();
    await expect(page.getByTestId("directory-up-to-date")).toContainText("2 people already up to date");
    await expect(page.getByRole("checkbox", { name: /^(Add|Update) / })).toHaveCount(0);

    // Later: a new starter, a changed email and someone who has left.
    await connect("e2e-later");
    await sql`update directory_connection set waiting = '{"added":1,"changed":1,"left":1}'
      where org_id = (select organization_id from "user" where email = ${email})`;
    await page.goto("/dashboard/people");
    await expect(page.getByTestId("directory-notice")).toContainText("3 changes to your people list to review");
    await expectAccessible(page);
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Review the changes" }).click();
    await expect(page.getByRole("checkbox", { name: "Add 1 person" })).toBeChecked();
    await page.getByText("People to update").click();
    await expect(page.getByText("Ada Obi: new email address, job title")).toBeVisible();
    const kim = page.getByRole("checkbox", { name: /Remove Kim Park/ });
    await expect(kim).not.toBeChecked();
    await kim.check();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Apply and remove 1 person" }).click();
    await expect(page.getByTestId("directory-done")).toContainText("1 person removed");
    await page.getByRole("link", { name: "See the people list" }).click();
    await expect(page.getByText("ada.new@e2e.example")).toBeVisible();
    await expect(page.getByText("Lee Diaz").first()).toBeVisible();
    await expect(page.getByText("Kim Park")).toHaveCount(0);

    // What the Connections page says about the last check.
    await page.goto("/dashboard/settings/connections");
    await expect(page.getByTestId("directory-checked")).toContainText("Nothing to review.");
    await sql`update directory_connection set problem = 'failed' where org_id = (select organization_id from "user" where email = ${email})`;
    await page.reload();
    await expect(page.getByTestId("directory-checked")).toContainText("couldn't read the whole directory");
    await expectAccessible(page);

    // Access taken away at Microsoft.
    await connect("no-such-key");
    await page.goto("/dashboard/settings/connections/people");
    await expect(page.getByRole("link", { name: "Go to Connections to reconnect" })).toBeVisible();
    await expectAccessible(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: "Go to Connections to reconnect" })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    for (const list of ["assessments", "changes"]) {
      await page.goto(`/dashboard/${list}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/dashboard");
    await expectAccessible(page);
    await page.goto("/dashboard/settings");
    await expect(page.getByTestId("activity-table")).toContainText("1 added, 1 updated, 1 removed");
    await expect(page.getByTestId("activity-table")).not.toContainText("Kim Park");
  } finally {
    await sql.end();
  }
});
