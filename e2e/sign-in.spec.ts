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
