import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, getEmails, getLinkFromEmail, signUp, uniqueEmail } from "./helpers";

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

  const sql = db();
  try {
    await sql`update assessment set close_at = now() + interval '20 days' where id = ${base.split("/").pop()!}`;
  } finally {
    await sql.end();
  }
  await context.clearCookies();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(link);
  const view = page.getByTestId("survey-view");
  await expect(view).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page).toHaveTitle("رأيك · Talentz");
  await expect(page.getByTestId("translation-note")).toContainText("translated by a computer");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // One kind of digits on the whole page, in every browser.
  expect(await page.getByTestId("survey-closing").innerText()).not.toMatch(/[\u0660-\u0669]/);
  // The circle to tap sits on the right of its label, where reading starts.
  const option = page.locator("form fieldset").first().locator("label").first();
  const box = (await option.boundingBox())!;
  const radio = (await option.getByRole("radio").boundingBox())!;
  expect(radio.x).toBeGreaterThan(box.x + box.width / 2);
  await expectNoAxeViolations(page);

  const total = await page.locator("form fieldset").count();
  await page.getByRole("button", { name: "إرسال إجاباتي" }).click();
  await expect(page.locator("#survey-error")).toContainText(String(total));
  // The message starts near the top, not under the bar at the bottom.
  await expect.poll(async () => (await page.locator("#survey-error").boundingBox())!.y).toBeLessThan(100);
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

test("translate the questions, review them, and let people switch language without losing answers", async ({ page, context }) => {
  test.setTimeout(90_000);
  const base = await draftSurvey(page, "Spring pulse");
  await page.getByLabel("Add a language").selectOption("es");
  await page.getByRole("button", { name: "Add and translate" }).click();
  await expect(page.getByRole("heading", { name: "Spanish questions" })).toBeVisible();
  const status = page.locator("#translation-status");

  // Part done is fine as a draft, but not as reviewed.
  const fields = page.getByRole("textbox", { name: "In Spanish" });
  await expect(fields.first()).toBeEnabled();
  // A Talentz template comes with a first translation, marked as not checked.
  await expect(fields.nth(1)).toHaveValue("Claridad");
  await expect(page.getByText("Drafted by AI, not checked by a person yet.").first()).toBeVisible();
  await fields.first().fill("Pulso de primavera");
  await fields.nth(1).fill("");
  await page.getByRole("checkbox", { name: /Someone fluent in Spanish/ }).check();
  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(status).toContainText("Nothing was saved yet");
  await expect(fields.nth(1)).toBeFocused();
  await page.getByRole("button", { name: "Save as a draft" }).click();
  await expect(status).toContainText("Saved as a draft");
  await expect(page.getByTestId("translation-state")).toContainText(/\d+ of \d+ lines translated/);
  await expectNoAxeViolations(page);

  const count = await fields.count();
  for (let i = 1; i < count; i++) await fields.nth(i).fill(`Frase ${i}`);
  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(page.getByTestId("translation-state")).toContainText("People can choose it");
  await page.getByRole("link", { name: "All languages" }).click();
  await expect(page.getByTestId("translation-list")).toContainText("Spanish");
  await expectNoAxeViolations(page);

  // Making Spanish the main language would delete the translation, so it says so first.
  await page.getByLabel("The questions are written in").selectOption("es");
  await expect(page.getByRole("button", { name: "Save and delete the Spanish translation" })).toBeVisible();
  await page.getByLabel("The questions are written in").selectOption("en");
  await expect(page.getByRole("button", { name: "Save language" })).toBeVisible();

  const person = uniqueEmail("luz");
  const [link] = await send(page, base, [person]);
  const [mail] = await getEmails(person);
  expect(mail.Text).toContain(`${link}#lang=es`);
  expect(mail.Text).toContain("Pulso de primavera");

  // A language can still be added while the survey is open.
  await page.goto(`${base}/languages`);
  await page.getByLabel("Add a language").selectOption("fr");
  await page.getByRole("button", { name: "Add and translate" }).click();
  const french = page.getByRole("textbox", { name: "In French" });
  await expect(french.first()).toBeEnabled();
  await page.getByRole("button", { name: "Remove French" }).click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  const yes = page.getByRole("button", { name: "Yes, remove it" });
  await expect(yes).toBeFocused();
  await expect(yes).toHaveCSS("outline-style", "solid");
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Keep it" }).press("Enter");
  await expect(page.getByRole("button", { name: "Remove French" })).toBeFocused();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (let i = 0; i < count; i++) await french.nth(i).fill(`Phrase ${i}`);
  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(french).toHaveCount(0);
  await expect(status).toContainText("People can choose French");
  await expect(status).toBeFocused();
  await expectNoAxeViolations(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  // The questions can't change now that people can answer in Spanish.
  await page.goto(`${base}/languages/es`);
  await expect(page.getByText("its words can't change")).toBeVisible();
  await expect(fields).toHaveCount(0);

  await context.clearCookies();
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(`${link}#lang=es`);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pulso de primavera");
  await expect(page.getByRole("group", { name: "Frase 2" })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.locator("form fieldset").first().getByRole("radio").nth(3).check({ force: true });
  await page.getByLabel("Idioma").selectOption("en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Spring pulse");
  await expect(page.locator("form fieldset").first().getByRole("radio").nth(3)).toBeChecked();
  expect(requests.filter((u) => u.includes("lang="))).toEqual([]);

  const total = await page.locator("form fieldset").count();
  for (let i = 1; i < total; i++) await page.locator("form fieldset").nth(i).getByRole("radio").nth(3).check({ force: true });
  await page.getByRole("button", { name: "Send my answers" }).click();
  await expect(page.getByTestId("survey-thanks")).toBeVisible();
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

test("a 360 in two languages: the rater reads about the person in Spanish", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await signUp(page, uniqueEmail("l360"), "Idiomas 360");
  await page.goto("/dashboard/people");
  await page.locator("#person-name").fill("Kim Lee");
  await page.locator("#person-email").fill(uniqueEmail("kim"));
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByTestId("person-status")).toHaveText("Kim Lee was added.");
  await page.goto("/dashboard/feedback/new");
  await page.locator("#start360-person").selectOption({ label: "Kim Lee" });
  await page.getByRole("button", { name: "Start the 360" }).click();
  await expect(page.getByRole("heading", { name: "Raters and links", level: 1 })).toBeVisible();
  const base = page.url().replace(/\/people$/, "");

  await page.goto(`${base}/languages`);
  await expect(page.getByTestId("feedback-languages")).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByLabel("Add a language").selectOption("es");
  await page.getByRole("button", { name: "Add and translate" }).click();
  const rows = page.locator("form > ul > li");
  const fields = page.getByRole("textbox", { name: "In Spanish" });
  await expect(fields.first()).toBeEnabled();
  // The person's name goes where {name} is, so a translation has to keep it.
  const count = await fields.count();
  const named: number[] = [];
  for (let i = 0; i < count; i++) {
    const hasName = (await rows.nth(i).innerText()).includes("{name}");
    if (hasName) named.push(i);
    await fields.nth(i).fill(hasName && named.length > 1 ? `{name} hace ${i}` : `Frase ${i}`);
  }
  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(rows.nth(named[0])).toContainText("Keep {name} exactly as it is");
  await fields.nth(named[0]).fill("{name} escucha.");
  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(page.getByTestId("translation-state")).toContainText("People can choose it");

  const sam = uniqueEmail("sam");
  await page.goto(`${base}/people`);
  await page.locator("#pasted").fill(`${sam}, Peer`);
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("rater-group-counts")).toContainText("Peers: 1");
  await page.goto(base);
  await page.getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toHaveText("Open. People with a link can answer.");
  await page.goto(`${base}/people`);
  await page.getByRole("button", { name: /Email links to/ }).click();
  await expect(page.getByTestId("send-summary")).toBeVisible();
  const link = await getLinkFromEmail(sam, SURVEY_LINK);

  const context = await browser.newContext({ locale: "es-ES" });
  const rater = await context.newPage();
  await rater.goto(link);
  await expect(rater.getByRole("heading", { level: 1 })).toHaveText("Opiniones sobre Kim");
  await expect(rater.getByTestId("anonymity-promise")).toContainText("Kim ve los resultados");
  await expect(rater.getByRole("group", { name: "Kim escucha." })).toBeVisible();
  await expect(rater.getByText("{name}")).toHaveCount(0);
  await expectNoAxeViolations(rater);
  await context.close();
});
