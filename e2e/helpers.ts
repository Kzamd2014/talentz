import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

export function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Wait for the newest Mailpit email sent to `to` and return its sign-in link. */
export async function getSignInLink(to: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await fetch(
          `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
        ).then((r) => r.json());
        const id = search.messages?.[0]?.ID;
        if (!id) return undefined;
        const message = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`).then(
          (r) => r.json(),
        );
        link = (message.Text as string).match(/https?:\/\/\S+magic-link\/verify\S+/)?.[0];
        return link;
      },
      { message: `sign-in email to ${to}`, timeout: 15_000 },
    )
    .toBeTruthy();
  return link!;
}

/** Request a sign-in link from the sign-in page. */
export async function requestLink(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

/** Sign in as a new practitioner and set up their organization. */
export async function signUp(page: Page, email: string, orgName: string) {
  await requestLink(page, email);
  await page.goto(await getSignInLink(email));
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByLabel("Organization name").fill(orgName);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set for browser tests.");
  return postgres(url, { max: 1 });
}
