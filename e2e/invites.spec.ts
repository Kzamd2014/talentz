import { expect, test } from "@playwright/test";
import { db, getEmails, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

const SURVEY_LINK = /https?:\/\/\S+\/s\/[A-Za-z0-9_-]{43}/;

test("invite people, send private links, remind and close", async ({ page }) => {
  const tag = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const person = (name: string) => `${name}-${tag}@example.com`;

  await signUp(page, uniqueEmail("inviter"), "Invite Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Spring pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");

  // Paste: one good row, one bad row, one duplicate.
  await page.getByRole("link", { name: "People and links" }).click();
  await page.getByLabel("Paste email addresses").fill(`${person("ana")}, Sales\nnot-an-email\n${person("ana").toUpperCase()}`);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toHaveText("Added 1 person. 2 rows skipped; see below.");
  await expect(page.getByTestId("add-problems")).toContainText("Line 2 (not-an-email): not a valid email address");
  await expect(page.getByTestId("add-problems")).toContainText("Line 3");
  await expect(page.getByTestId("add-problems")).toContainText("appears earlier in the list");

  // CSV upload, including someone already invited.
  await page.getByLabel("Or upload a CSV file").setInputFiles({
    name: "people.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`email,group\n${person("ben")},Ops\n${person("cam")},Ops\n${person("ana")},Sales\n`),
  });
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toHaveText("Added 2 people. 1 already invited, skipped.");
  await expect(page.getByRole("cell", { name: person("cam"), exact: true })).toBeVisible();

  // Links can't go out until the assessment is open.
  // The Overview's next step says to open it; opening also works right here.
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByTestId("next-step")).toContainText("Open it for answers");
  await page.getByRole("link", { name: "People and links" }).click();
  // Wait for the page itself: the Overview, kept hidden after leaving it, has the same button.
  await expect(page).toHaveURL(/\/people$/);
  await page.getByRole("button", { name: "Open for answers" }).click();

  // Email everyone: each gets a working, unique link.
  await page.getByRole("button", { name: "Email links to 3 people" }).click();
  await expect(page.getByTestId("send-summary")).toHaveText("Sent 3 invitations.");
  const links = await Promise.all(["ana", "ben", "cam"].map((n) => getLinkFromEmail(person(n), SURVEY_LINK)));
  expect(new Set(links).size).toBe(3);
  await page.goto(links[0]);
  await expect(page.getByText("Invite Co would like your views.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send my answers" })).toBeVisible();

  // Someone added later is emailed too; links can't be copied outside the demo.
  await page.goto(`${base}/people`);
  await page.getByLabel("Paste email addresses").fill(person("dee"));
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toHaveText("Added 1 person.");
  await expect(page.getByRole("button", { name: "Get links to send yourself" })).toHaveCount(0);
  await page.getByRole("button", { name: "Email links to 1 person" }).click();
  await expect(page.getByTestId("send-summary")).toHaveText("Sent 1 invitation.");
  await page.goto(await getLinkFromEmail(person("dee"), SURVEY_LINK));
  await expect(page.getByRole("button", { name: "Send my answers" })).toBeVisible();

  // Pretend ana has answered, then remind: only the other 3 get a reminder,
  // and the page says how many, never who.
  const sql = db();
  try {
    await sql`update invite set used = true where email = ${person("ana")}`;
  } finally {
    await sql.end();
  }
  await page.goto(`${base}/people`);
  await page.getByRole("button", { name: "Remind people who haven't answered" }).click();
  await expect(page.getByTestId("send-summary")).toHaveText("Reminder sent to 3 people.");
  // ana (answered) and ben (not answered) look exactly the same in the list.
  const rowText = async (n: string) =>
    (await page.getByRole("row").filter({ hasText: person(n) }).textContent())!.replace(person(n), "");
  expect(await rowText("ana")).toBe((await rowText("ben")).replace("Ops", "Sales"));
  for (const n of ["ben", "cam", "dee"]) {
    await expect.poll(async () => (await getEmails(person(n))).some((m) => m.Subject.startsWith("Reminder:"))).toBe(true);
  }
  expect((await getEmails(person("ana"))).some((m) => m.Subject.startsWith("Reminder:"))).toBe(false);

  // The reminder link replaces the old one.
  const reminderLink = await getLinkFromEmail(person("ben"), SURVEY_LINK);
  expect(reminderLink).not.toBe(links[1]);
  await page.goto(links[1]);
  await expect(page.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();

  // The overview shows a count, never names.
  await page.goto(base);
  await expect(page.getByTestId("response-count")).toHaveText("0");

  // Close: links show the closed page.
  await page.getByRole("button", { name: "Close now" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Closed.");
  await page.goto(reminderLink);
  await expect(page.getByRole("heading", { name: "This survey is closed" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Spring pulse");
});

test("a made-up link shows a friendly message", async ({ page }) => {
  await page.goto(`/s/${"a".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  await page.goto("/s/nonsense");
  await expect(page.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
});
