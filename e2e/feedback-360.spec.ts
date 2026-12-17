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

test("a practitioner starts a 360, adds raters, and the person suggests one who is approved", async ({ page, browser }) => {
  await signUp(page, uniqueEmail("p360"), "Feedback Co");
  const tag = Date.now().toString(36);
  const kim = `kim-${tag}@f360.test`;
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(kim);
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");

  await page.getByRole("link", { name: "360 feedback", exact: true }).click();
  await expect(page.getByTestId("no-360s")).toBeVisible();
  await expectAccessible(page);
  await page.getByTestId("start-360").click();
  await expect(page.getByRole("heading", { name: "Start a 360" })).toBeVisible();
  await page.getByRole("button", { name: "Start the 360" }).click();
  await expect(page.locator("#start360-person")).toBeFocused();
  await expectAccessible(page);
  await page.locator("#start360-person").selectOption({ label: "Kim Lee" });
  await page.getByRole("button", { name: "Start the 360" }).click();

  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  await expect(page.getByTestId("feedback-intro")).toContainText("Kim Lee");
  await page.locator("#pasted").fill(`sam-${tag}@f360.test, Manager\npat-${tag}@f360.test, Peers\n${kim}, Peer\nash-${tag}@f360.test, Sales`);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toContainText("Added 2 people. 2 not added");
  await expect(page.getByTestId("add-refused")).toContainText("the person the 360 is about");
  await expect(page.getByTestId("add-refused")).toContainText("needs a group");
  await expect(page.getByTestId("rater-group-counts")).toContainText("Manager: 1");
  await expect(page.getByTestId("rater-group-counts")).toContainText("Peers: 1");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Copy a link" }).click();
  const url = (await page.getByTestId("subject-link-url").textContent())!.trim();
  expect(url).toMatch(/\/f\/[A-Za-z0-9_-]{43}$/);

  // The person's own page, with no sign-in.
  const personContext = await browser.newContext();
  const person = await personContext.newPage();
  await person.goto(new URL(url).pathname);
  await expect(person.getByRole("heading", { name: "Your 360 feedback, Kim" })).toBeVisible();
  await expect(person.getByTestId("feedback-notice")).toContainText("at least 5 people");
  await expect(person.getByText(`sam-${tag}`)).toHaveCount(0);
  await expectAccessible(person);
  await person.getByLabel("Their work email").fill(`lee-${tag}@f360.test`);
  await person.getByLabel("How they work with you").selectOption({ label: "Reports to me" });
  await person.getByRole("button", { name: "Suggest" }).click();
  await expect(person.getByTestId("suggest-status")).toContainText("sent to your people team");
  await expect(person.getByTestId("my-suggestions")).toContainText(`lee-${tag}@f360.test`);
  await personContext.close();

  await page.reload();
  await expect(page.getByTestId("rater-suggestions")).toContainText(`lee-${tag}@f360.test`);
  await page.getByRole("button", { name: `Approve lee-${tag}@f360.test` }).click();
  await expect(page.getByTestId("suggestion-status")).toContainText("Added to the raters.");
  await expect(page.getByTestId("suggestion-status")).toBeFocused();
  await page.reload();
  await expect(page.getByTestId("rater-group-counts")).toContainText("Direct reports: 1");

  await page.goto("/dashboard/feedback");
  await expect(page.getByTestId("feedback-table")).toContainText("Kim Lee");
});
