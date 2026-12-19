import { expect, test } from "@playwright/test";
import { db, getSignInLink, requestLink, signUp, uniqueEmail } from "./helpers";

test("a signed-out visitor to a dashboard page is sent to sign-in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a sign-in link arrives by email, signs in and sets up the organization", async ({ page }) => {
  const email = uniqueEmail("new");
  await signUp(page, email, "Acme Health");
  const sidebar = page.getByRole("complementary", { name: "Dashboard" });
  await expect(sidebar.getByText("Acme Health", { exact: true })).toBeVisible();
  await expect(sidebar.getByText(email, { exact: true })).toBeVisible();
  await expect(page.getByText("Your first assessment, in four steps")).toBeVisible();

  // Signing out and back in goes straight to the dashboard.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);

  await requestLink(page, email);
  await page.goto(await getSignInLink(email));
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("a sign-in link can't be used twice", async ({ page, browser }) => {
  const email = uniqueEmail("reuse");
  await requestLink(page, email);
  const link = await getSignInLink(email);
  await page.goto(link);
  await expect(page).toHaveURL(/\/welcome$/);

  const other = await browser.newPage();
  await other.goto(link);
  await expect(other).toHaveURL(/\/sign-in\/link-expired/);
  await expect(
    other.getByRole("heading", { name: "This sign-in link no longer works" }),
  ).toBeVisible();
  await other.close();
});

test("an expired sign-in link is refused", async ({ page }) => {
  const email = uniqueEmail("expired");
  await requestLink(page, email);
  const link = await getSignInLink(email);

  // Make every outstanding sign-in token look 16 minutes old.
  const sql = db();
  try {
    await sql`update verification set expires_at = now() - interval '1 minute' where value like ${'%' + email + '%'}`;
  } finally {
    await sql.end();
  }

  await page.goto(link);
  await expect(page).toHaveURL(/\/sign-in\/link-expired/);
  await expect(page.getByText(/expired or has already been used/)).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("an invalid email address gets a plain message", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Work email").fill("not-an-email");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.locator("#email-error")).toHaveText("Enter a valid email address.");
});

test("Google and Microsoft buttons send people to the provider and back to Talentz", async ({ page }) => {
  for (const [name, host, callback] of [
    ["Google", "accounts.google.com", "/api/auth/callback/google"],
    ["Microsoft", "login.microsoftonline.com", "/api/auth/callback/microsoft"],
  ] as const) {
    let target: URL | undefined;
    // Stop at the provider: these tests never leave the machine.
    await page.route((url) => url.protocol === "https:" && url.host === host, async (route) => {
      target = new URL(route.request().url());
      await route.fulfill({ status: 200, contentType: "text/html", body: "<title>provider</title>" });
    });
    await page.goto("/sign-in");
    await page.getByRole("button", { name: `Sign in with ${name}` }).click();
    await expect.poll(() => target?.host).toBe(host);
    expect(new URL(target!.searchParams.get("redirect_uri")!).pathname).toBe(callback);
    expect(target!.searchParams.get("scope")).toMatch(/email/);
  }
});

test("starting a sign-in from outside the sign-in page is switched off", async ({ request }) => {
  const magic = await request.post("/api/auth/sign-in/magic-link", { data: { email: "bot@example.com" } });
  expect(magic.status()).toBe(404);
  const social = await request.post("/api/auth/sign-in/social", { data: { provider: "google" } });
  expect(social.status()).toBe(404);
});
