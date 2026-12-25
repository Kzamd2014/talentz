import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { getEmails, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

const SURVEY_LINK = /https?:\/\/\S+\/s\/[A-Za-z0-9_-]{43}/;

async function expectNoAxeViolations(page: Page) {
  await expect(async () => {
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  }).toPass();
}

/** A draft pulse, on its Languages page. Returns the assessment's address. */
async function draftSurvey(page: Page, name: string) {
  await signUp(page, uniqueEmail("linguist"), "Idiomas Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill(name);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");
  await page.getByRole("link", { name: "Language: English" }).click();
  await expect(page.getByRole("heading", { name: "Languages", level: 1 })).toBeVisible();
  return base;
}

/** Open the survey and email links. Returns each person's link. */
async function send(page: Page, base: string, people: string[]) {
  await page.goto(`${base}/people`);
  await page.getByLabel("Paste email addresses").fill(people.join("\n"));
  await page.getByRole("button", { name: "Add people" }).click();
  await page.getByRole("button", { name: "Open for answers" }).click();
  await page.getByRole("button", { name: /Email links to/ }).click();
  await expect(page.getByTestId("send-summary")).toBeVisible();
  return Promise.all(people.map((p) => getLinkFromEmail(p, SURVEY_LINK)));
}

test("a survey in Arabic: the email, the page and its reading direction", async ({ page, context }) => {
  const base = await draftSurvey(page, "Winter pulse");
  await page.getByLabel("The questions are written in").selectOption("ar");
  await page.getByRole("button", { name: "Save language" }).click();
  await expect(page.getByTestId("language-status")).toContainText("Arabic");
  await expect(page.getByRole("button", { name: "Save language" })).toBeFocused();
  await expect(page.getByTestId("unreviewed-note")).toContainText("translated by a computer");
  await expectNoAxeViolations(page);

  const person = uniqueEmail("amal");
  const [link] = await send(page, base, [person]);
  const [mail] = await getEmails(person);
  expect(mail.Subject).toContain("معرفة رأيك");

  await context.clearCookies();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(link);
  const view = page.getByTestId("survey-view");
  await expect(view).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page).toHaveTitle("رأيك · Talentz");
  await expect(page.getByTestId("translation-note")).toContainText("translated by a computer");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // The circle to tap sits on the right of its label, where reading starts.
  const option = page.locator("form fieldset").first().locator("label").first();
  const box = (await option.boundingBox())!;
  const radio = (await option.getByRole("radio").boundingBox())!;
  expect(radio.x).toBeGreaterThan(box.x + box.width / 2);
  await expectNoAxeViolations(page);

  const total = await page.locator("form fieldset").count();
  await page.getByRole("button", { name: "إرسال إجاباتي" }).click();
  await expect(page.locator("#survey-error")).toContainText(String(total));
  for (let i = 0; i < total; i++) await page.locator("form fieldset").nth(i).getByText("أوافق", { exact: true }).click();
  await page.getByRole("button", { name: "إرسال إجاباتي" }).click();
  await expect(page.getByTestId("survey-thanks")).toBeVisible();

  // Once open, the language is fixed.
  await page.goto(link);
  await expect(page.getByText("You've already answered")).toBeVisible();
});

test("a link that can't be used answers in the browser's language", async ({ browser }) => {
  const context = await browser.newContext({ locale: "fr-CA" });
  const page = await context.newPage();
  await page.goto(`/s/${"A".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "Ce lien ne fonctionne pas" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page).toHaveTitle("Ce lien ne fonctionne pas · Talentz");
  await expectNoAxeViolations(page);
  await context.close();
});

test("a code page in the reader's language, with a picker", async ({ browser }) => {
  const context = await browser.newContext({ locale: "es-MX", viewport: { width: 320, height: 740 } });
  const page = await context.newPage();
  await page.goto("/code");
  await expect(page.getByRole("heading", { name: "Escriba su código" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.getByLabel("Su código").fill("hola");
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByTestId("code-error")).toContainText("no parece un código");
  await expectNoAxeViolations(page);
  await page.getByLabel("Idioma").selectOption("ar");
  await expect(page.getByTestId("code-error")).toContainText("K7MQ2-XR4TB");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectNoAxeViolations(page);
  await context.close();
});
