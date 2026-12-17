import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

// The file input only reacts once the page has hydrated; on a slow runner the
// first choice can land before that, so choose the file again until it shows.
async function chooseFile(page: Page, file: { name: string; mimeType: string; buffer: Buffer }, shows: string) {
  await expect(async () => {
    await page.locator("#import-file").setInputFiles(file);
    await expect(page.getByTestId(shows)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
}

test("a practitioner imports people from a CSV, previews, confirms, and the same file again changes nothing", async ({ page }) => {
  await signUp(page, uniqueEmail("importer"), "Import Co");
  await page.goto("/dashboard/people");
  await page.getByTestId("import-link").click();
  await expect(page.getByRole("heading", { name: "Import people from a file" })).toBeVisible();
  await expectAccessible(page);

  const tag = Date.now().toString(36);
  const csv = [
    "Employee Name,Work Email,Department,Job Title",
    `"Lee, Kim",kim-${tag}@import.test,Sales,Lead`,
    `Pat Ng,pat-${tag}@import.test,Ops,`,
    "No Email,,,",
  ].join("\n");
  const file = { name: "people.csv", mimeType: "text/csv", buffer: Buffer.from(csv) };
  await chooseFile(page, file, "import-preview");
  await expect(page.locator("#import-preview-heading")).toBeFocused();
  await expect(page.locator("#import-map-name")).toHaveValue("0");
  await expect(page.locator("#import-map-team")).toHaveValue("2");
  await expect(page.getByTestId("import-counts")).toContainText("2 people to add");
  await expect(page.getByTestId("import-counts")).toContainText("New teams: Sales, Ops");
  await expect(page.getByTestId("import-problems")).toContainText("Line 4");
  await expectAccessible(page);

  // Nothing is saved before confirming.
  await page.goto("/dashboard/people");
  await expect(page.getByTestId("no-people")).toBeVisible();

  await page.goto("/dashboard/people/import");
  await chooseFile(page, file, "import-preview");
  await page.getByTestId("import-apply").click();
  await expect(page.getByTestId("import-done")).toBeFocused();
  await expect(page.getByTestId("import-done").locator("..")).toContainText("2 people added");

  await page.goto("/dashboard/people/import");
  await chooseFile(page, file, "import-counts");
  await expect(page.getByTestId("import-counts")).toContainText("0 people to add");
  await expect(page.getByTestId("import-counts")).toContainText("2 people already up to date");
});

test("an owner creates an API key, sees it once, uses it, and revokes it", async ({ page, request }) => {
  await signUp(page, uniqueEmail("apiowner"), "API Co");
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("heading", { name: "API keys" })).toBeVisible();
  await page.locator("#api-key-name").fill("HR sync");
  await page.getByRole("button", { name: "Create API key" }).click();
  await expect(page.getByTestId("api-key-new")).toBeFocused();
  const key = (await page.getByTestId("api-key-value").textContent())!.trim();
  expect(key).toMatch(/^tz_[A-Za-z0-9_-]{43}$/);
  await expectAccessible(page);

  const ok = await request.get("/api/v1/people", { headers: { authorization: `Bearer ${key}` } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ people: [] });
  const write = await request.post("/api/v1/people", { headers: { authorization: `Bearer ${key}` }, data: { name: "Kim", email: "kim@api.test" } });
  expect(write.status()).toBe(403);

  await page.reload();
  await expect(page.getByTestId("api-key-list")).toContainText("HR sync");
  await expect(page.getByTestId("api-key-value")).toHaveCount(0);
  // By keyboard: focus moves to Cancel on asking, back to Revoke on cancelling, and to the heading once revoked.
  await page.getByRole("button", { name: "Revoke HR sync" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Revoke HR sync" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Yes, revoke" }).click();
  await expect(page.getByTestId("api-key-list")).toContainText("revoked");
  await expect(page.locator("#api-heading")).toBeFocused();
  const refused = await request.get("/api/v1/people", { headers: { authorization: `Bearer ${key}` } });
  expect(refused.status()).toBe(401);
});
