import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { CLIENT, type FakeService, fakeService } from "../src/test/fake-service";
import { fakeDns } from "./fake-dns";
import { db, signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

const records = new Map<string, string[]>();
let dns: Awaited<ReturnType<typeof fakeDns>>;
let service: FakeService;
test.beforeAll(async () => {
  dns = await fakeDns(records);
  service = await fakeService();
});
test.afterAll(async () => {
  await dns.close();
  await service.close();
});

const PAGE = "/dashboard/settings/sign-in";

test("an owner proves an email domain with a DNS record", async ({ page }) => {
  const domain = `co-${Date.now()}.example`;
  await signUp(page, uniqueEmail("domain"), "Domain Co");
  await page.goto(PAGE);
  await page.locator("#domain").fill("not a domain");
  await page.getByRole("button", { name: "Add domain" }).click();
  await expect(page.getByTestId("domain-status")).toContainText("Enter a domain such as example.com");
  await expect(page.locator("#domain")).toHaveValue("not a domain");
  await page.locator("#domain").fill(`@${domain.toUpperCase()}`);
  await page.getByRole("button", { name: "Add domain" }).click();
  await expect(page.getByTestId("domain-list")).toContainText("Not proved yet");
  await expectAccessible(page);

  const check = page.getByRole("button", { name: `Check the record for ${domain}` });
  await check.click();
  await expect(page.getByText("We didn't find the record yet.")).toBeVisible();
  records.set(`_talentz-challenge.${domain}`, ["talentz-verify=something-else"]);
  await check.click();
  await expect(page.getByText("its value is different")).toBeVisible();

  const value = await page.locator("code", { hasText: "talentz-verify=" }).textContent();
  records.set(`_talentz-challenge.${domain}`, ["v=spf1 -all", value!]);
  await check.click();
  await expect(page.getByText(`${domain} is proved.`)).toBeVisible();
  await expect(check).toHaveCount(0);
  await expect(page.getByTestId("domain-list")).toContainText("Proved");
  const sql = db();
  try {
    await sql`update organization_domain set missing_since = now() where domain = ${domain}`;
  } finally {
    await sql.end();
  }
  await page.reload();
  await expect(page.getByTestId("domain-missing")).toContainText("has been gone since");
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectAccessible(page);

  await page.getByRole("button", { name: `Remove ${domain}` }).click();
  await page.getByRole("button", { name: "Yes, remove" }).click();
  await expect(page.getByTestId("domain-list")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your email domains" })).toBeFocused();
  await page.goto("/dashboard/settings");
  await expect(page.getByTestId("activity-table")).toContainText(`proved the email domain ${domain}`);
});

test("an owner sets up company sign-in, and only invited colleagues can use it", async ({ page, browser }) => {
  const domain = `sso-${Date.now()}.example`;
  const owner = `ana@${domain}`;
  await signUp(page, owner, "Service Co");
  await page.goto("/dashboard/settings");
  await page.getByRole("link", { name: "Open company sign-in" }).click();
  await expect(page.getByRole("heading", { name: "Company sign-in", level: 1 })).toBeVisible();
  await expect(page.getByTestId("company-sign-in-preview")).toContainText("Preview");
  await expectAccessible(page);

  // Nothing is offered on the sign-in page for this domain yet.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/sign-in/company");
  await visitor.locator("#company-email").fill(`pat@${domain}`);
  await visitor.getByRole("button", { name: "Continue" }).click();
  await expect(visitor.getByText("Company sign-in isn't set up for that address.")).toBeVisible();
  await expectAccessible(visitor);

  const sql = db();
  try {
    await sql`insert into organization_domain (org_id, domain, proof, verified_at) select organization_id, ${domain}, 'x', now() from "user" where email = ${owner}`;
  } finally {
    await sql.end();
  }
  await page.goto(PAGE);
  await page.getByLabel("Service address (issuer)").fill("https://login.microsoftonline.com/common/v2.0");
  await page.getByLabel("Client ID").fill(CLIENT.id);
  await page.getByLabel("Client secret").fill(CLIENT.secret);
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByTestId("service-status")).toContainText("shared by every organization");
  await expect(page.getByLabel("Service address (issuer)")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Service address (issuer)").fill(service.url);
  await page.getByLabel("Client secret").fill(CLIENT.secret);
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByTestId("service-status")).toHaveText("Saved. Now try it.");
  await expect(page.getByRole("button", { name: "Save settings" })).toBeFocused();
  await expect(page.getByLabel("Service address (issuer)")).toHaveValue(service.url);
  await expect(page.getByRole("button", { name: "Try signing in" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(CLIENT.secret);
  await expect(page.getByRole("button", { name: "Turn on company sign-in" })).toHaveCount(0);

  // A trial that comes back with someone from elsewhere explains itself.
  service.says = { sub: "guest", email: "guest@elsewhere.example" };
  await page.getByRole("button", { name: "Try signing in" }).click();
  await expect(page.getByTestId("trial-result")).toContainText("isn't at one of your proved domains");
  await expectAccessible(page);
  service.says = { sub: "ana", email: owner };
  await page.getByRole("button", { name: "Try signing in" }).click();
  await expect(page.getByTestId("trial-result")).toContainText("It works.");
  await page.getByRole("button", { name: "Turn on company sign-in" }).click();
  await expect(page.getByTestId("company-sign-in-state")).toContainText("Company sign-in is on.");
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectAccessible(page);

  const signInAs = async (sub: string) => {
    service.says = { sub, email: `${sub}@${domain}` };
    await visitor.goto("/sign-in");
    await visitor.getByRole("link", { name: "Use company sign-in" }).click();
    await visitor.locator("#company-email").fill(`${sub}@${domain}`);
    await visitor.getByRole("button", { name: "Continue" }).click();
  };
  await signInAs("pat");
  await expect(visitor.getByText("Ask an owner of its Talentz to invite you")).toBeVisible();
  await expectAccessible(visitor);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/dashboard/settings");
  await page.getByLabel("Colleague's work email").fill(`pat@${domain}`);
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByTestId("colleague-invites")).toContainText(`pat@${domain}`);
  await signInAs("pat");
  await expect(visitor).toHaveURL(/\/dashboard$/);
  await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();

  await page.goto(PAGE);
  await expect(page.getByText("1 person is linked")).toBeVisible();
  await expect(page.getByTestId("company-coverage")).toContainText("It would apply to 1 person");
  await page.getByRole("button", { name: "Require company sign-in" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, require it" }).click();
  await expect(page.getByTestId("company-required-state")).toContainText("Company sign-in is required.");
  await expect(page.locator("#require-heading")).toBeFocused();
  await expectAccessible(page);
  // The colleague, already in through the service, stays in; signed in by link, they'd be asked to use it.
  await visitor.goto("/dashboard");
  await expect(visitor).toHaveURL(/\/dashboard$/);
  const again = db();
  try {
    await again`update session set company_org_id = null where user_id = (select id from "user" where email = ${`pat@${domain}`})`;
  } finally {
    await again.end();
  }
  await visitor.goto("/dashboard");
  await expect(visitor.getByText("Your organization asks you to sign in with your work account.")).toBeVisible();
  await expectAccessible(visitor);
  await signInAs("pat");
  await expect(visitor).toHaveURL(/\/dashboard$/);
  await page.getByRole("button", { name: "Turn off company sign-in" }).click();
  await expect(page.getByTestId("company-sign-in-state")).toContainText("Company sign-in is off.");
  await page.goto("/dashboard/settings");
  await expect(page.getByTestId("activity-table")).toContainText("turned on company sign-in");
  await expect(page.getByTestId("activity-table")).not.toContainText("signed in with");
  await page.getByRole("link", { name: "Open the full activity log" }).click();
  await expect(page.getByTestId("activity-log")).toContainText("signed in with company sign-in");
  await expectAccessible(page);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download as a spreadsheet (CSV)" }).click()]);
  expect(file.suggestedFilename()).toBe("talentz-activity.csv");
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByLabel("To", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Show these days" }).click();
  await expect(page.getByTestId("activity-count")).toHaveText("Nothing in this period.");
  // Colleagues who aren't owners can't open it.
  await visitor.goto("/dashboard/settings/activity");
  await expect(visitor.getByText("Your organization asks you").or(visitor.getByTestId("activity-owners-only"))).toBeVisible();
});
