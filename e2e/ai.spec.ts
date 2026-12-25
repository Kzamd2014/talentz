/**
 * Optional AI features against a fake OpenAI-compatible service started by
 * this test. No real AI provider is ever called. The app must run with
 * AI_ALLOW_HTTP_BASE_URL=on so it may call the fake service over plain http.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { db, signUp, uniqueEmail } from "./helpers";

let server: Server;
let baseUrl = "";
let mode: "ok" | "fail" = "ok";
const requests: string[] = [];

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      requests.push(body);
      if (mode === "fail") {
        res.writeHead(503).end("overloaded");
        return;
      }
      const wantsAsk = body.includes("match a question about survey results");
      const wantsImpact = body.includes("what changed in an organization");
      const wantsChangePlan = body.includes("plan an organizational change");
      const wantsPlan = body.includes("action plan");
      const wantsRehearsal = body.includes("rehearse an announcement");
      const wantsTranslation = body.includes("You translate a workplace survey");
      const content = wantsTranslation
        ? { lines: [...body.matchAll(/\[(\d+)\] \((?:survey name|section name|statement|open question)\)/g)].map(([, id]) => ({ id: Number(id), text: `Frase ${id}` })) }
        : wantsAsk
        ? { topic: "groups", order: "low", sources: [1], groups: [], areas: [], sinceStart: false, byGap: false, changesOnly: false }
        : wantsRehearsal
        ? {
            concerns: ["why", "belief", "support", "leadership", "capacity"].map((id) => ({ id, reaction: `People may doubt this (${id}).`, questions: ["Why now?"] })),
            lines: [{ quote: "The new rota starts on Monday.", why: "It may feel sudden.", concerns: ["capacity"], suggestion: "Give more notice." }],
            rewrite: "The new rota starts on [date].",
          }
        : wantsImpact
        ? { paragraphs: ["App use climbed steadily and is close to target."] }
        : wantsChangePlan
        ? { items: [{ stage: "prepare", title: "Meet Stakeholder 1 early", detail: "Influence there is very high and support is low." }] }
        : wantsPlan
        ? { items: [{ title: "Share weekly priorities", detail: "Clarity is the largest gap. Start a short weekly check-in." }] }
        : { themes: [{ name: "Heavy workload", summary: "Several people say the workload is too high.", commentIds: [1, 2, 3, 4, 5], quoteIds: [1] }] };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function expectAccessible(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

/** A pulse with 5 responses whose comments mention an invited person by name. */
async function pulseWithComments(page: Page) {
  await signUp(page, uniqueEmail("ai"), "AI Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("AI pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const id = page.url().match(/assessments\/([0-9a-f-]{36})/)![1];
  const sql = db();
  try {
    await sql`insert into invite (assessment_id, email, token_hash) values (${id}, 'dana.ruiz@example.com', ${crypto.randomUUID()})`;
    const items = await sql`select id, type from item where assessment_id = ${id}`;
    for (let n = 0; n < 5; n++) {
      const [r] = await sql`insert into response (assessment_id, group_tag, submitted_on) values (${id}, 'Ops', current_date) returning id`;
      for (const i of items) {
        if (i.type === "rating") await sql`insert into answer (response_id, item_id, rating) values (${r.id}, ${i.id}, 3)`;
        else await sql`insert into answer (response_id, item_id, comment) values (${r.id}, ${i.id}, ${`dana gives us too much work ${n}`})`;
      }
    }
  } finally {
    await sql.end();
  }
  return id;
}

test("AI is optional: off by default, then themes and a plan from the org's own key, with fallback", async ({ page }) => {
  const id = await pulseWithComments(page);

  // No key: no AI buttons, keyword themes and template plan as before.
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByTestId("theme-list")).toBeVisible();
  await expect(page.getByRole("button", { name: /with AI/ })).toHaveCount(0);
  await page.goto(`/dashboard/assessments/${id}/plan`);
  await expect(page.getByTestId("plan-item").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Draft with AI" })).toHaveCount(0);

  // Add a key in Settings.
  await page.goto("/dashboard/settings");
  await expectAccessible(page);
  // ChatGPT and Gemini need only a key: no address, and the model is optional.
  for (const [provider, model] of [["openai", "gpt-6.2-sol"], ["gemini", "gemini-3.8-flash"]]) {
    await page.locator("#ai-provider").selectOption(provider);
    await expect(page.locator("#ai-base-url")).toHaveCount(0);
    await expect(page.locator("#ai-model")).toHaveAttribute("placeholder", model);
    await expect(page.locator("#ai-model-help")).toContainText(`Leave blank to use ${model}`);
  }
  await page.locator("#ai-provider").selectOption("openai-compatible");
  await page.locator("#ai-base-url").fill(baseUrl);
  await page.locator("#ai-model").fill("fake-model");
  await page.locator("#ai-key").fill("sk-fake-key-123456");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "won't be shown again" })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("key-status")).toContainText("A key is saved");
  await expect(page.locator("#ai-key")).toHaveValue("");
  const settingsHtml = await (await page.request.get("/dashboard/settings")).text();
  expect(settingsHtml).not.toContain("sk-fake-key-123456");
  await expectAccessible(page);

  // A failing AI shows the keyword themes and a plain message.
  mode = "fail";
  await page.goto(`/dashboard/assessments/${id}/results`);
  await page.getByRole("button", { name: "Write themes with AI" }).click();
  await expect(page.getByTestId("ai-error")).toContainText("results without AI are shown");
  await expect(page.getByTestId("theme-list")).toBeVisible();

  // A working AI writes themes. Names never reach it, and groups are never sent.
  mode = "ok";
  requests.length = 0;
  await page.getByRole("button", { name: "Write themes with AI" }).click();
  await expect(page.getByTestId("ai-theme-list")).toContainText("Heavy workload");
  await expect(page.getByTestId("ai-theme-list")).toContainText("dana gives us too much work 0");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain("[name] gives us too much work");
  expect(requests[0].toLowerCase()).not.toContain("dana");
  expect(requests[0]).not.toContain("Ops");
  await expectAccessible(page);

  // AI plan draft, edited and saved.
  await page.goto(`/dashboard/assessments/${id}/plan`);
  await page.getByRole("button", { name: "Draft with AI" }).click();
  await expect(page.getByTestId("plan-status")).toContainText("Drafted with AI");
  await expect(page.getByTestId("plan-item")).toHaveCount(1);
  await expect(page.locator("[id^=title-]").first()).toHaveValue("Share weekly priorities");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("plan-status")).toContainText("Plan saved");

  // Ask a question: the AI picks what to look up, and gets no scores or comments.
  const sql = db();
  await sql`update assessment set status = 'open' where id = ${id}`.finally(() => sql.end());
  requests.length = 0;
  await page.goto("/dashboard/ask");
  await expect(page.getByTestId("ask-ai")).toContainText("go to your AI provider");
  await expect(page.locator("#ask-question")).toBeEnabled();
  await page.locator("#ask-question").fill("which bunch is most frazzled");
  await page.locator("#ask-question").press("Enter");
  await expect(page.getByTestId("ask-reading")).toContainText("Your AI provider matched this to: scores by group");
  await expect(page.getByTestId("ask-part")).toContainText("Ops is at 3.00");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain("AI pulse");
  expect(requests[0].toLowerCase()).not.toMatch(/3\.00|dana|too much work/);
  await expectAccessible(page);

  // Back to keyword themes, then turn AI off.
  await page.goto(`/dashboard/assessments/${id}/results`);
  await page.getByRole("button", { name: "Use keyword themes instead" }).click();
  await expect(page.getByTestId("theme-list")).toBeVisible();
  await page.goto("/dashboard/settings");
  await page.locator("#ai-provider").selectOption("none");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "AI is off" })).toBeVisible();
  await page.goto(`/dashboard/assessments/${id}/results`);
  await expect(page.getByTestId("theme-list")).toBeVisible();
  await expect(page.getByRole("button", { name: /with AI/ })).toHaveCount(0);
});

test("a change plan can be drafted with AI, sending no stakeholder names, and falls back without it", async ({ page }) => {
  await signUp(page, uniqueEmail("ai-change"), "AI Change Co");
  await page.goto("/dashboard/settings");
  await page.locator("#ai-provider").selectOption("openai-compatible");
  await page.locator("#ai-base-url").fill(baseUrl);
  await page.locator("#ai-model").fill("fake-model");
  await page.locator("#ai-key").fill("sk-fake-key-123456");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "won't be shown again" })).toBeVisible();

  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  const changeUrl = page.url();
  await page.goto(`${changeUrl}/stakeholders`);
  await page.locator("#stakeholder-name").fill("Priya Shah");
  await page.locator("#stakeholder-group").fill("Sales");
  await page.locator("#stakeholder-influence").selectOption("5");
  await page.locator("#stakeholder-support").selectOption("1");
  await page.getByLabel("Notes (optional)").fill("Secret worry about bonuses");
  await page.getByRole("button", { name: "Add to the map" }).click();
  await expect(page.getByTestId("stakeholder-status")).toHaveText("Priya Shah was added to the map.");

  await page.goto(`${changeUrl}/plan`);
  await expect(page.getByTestId("change-plan-source")).toContainText("never names, groups or notes");
  mode = "ok";
  const before = requests.length;
  await page.getByRole("button", { name: "Draft with AI" }).click();
  await expect(page.getByTestId("change-plan-status")).toContainText("Drafted with AI");
  await expect(page.getByTestId("stage-prepare").getByLabel("Action", { exact: true })).toHaveValue("Meet Stakeholder 1 early");
  const sent = requests.slice(before).join("\n");
  expect(sent).toContain("Stakeholder 1: very high influence, resisting");
  for (const secret of ["Priya", "Shah", "bonuses"]) expect(sent).not.toContain(secret);
  await expectAccessible(page);

  // The rehearsal sends the draft with known names hidden, and says it is a guess.
  await page.goto(`${changeUrl}/rehearsal`);
  const sentBefore = requests.length;
  await page.getByLabel("Your draft announcement").fill("The new rota starts on Monday. Questions? Ask Priya or priya@example.com.");
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.getByTestId("rehearsal-label")).toContainText("AI guesses, not facts.");
  await expect(page.getByTestId("rehearsal-line")).toContainText("The new rota starts on Monday.");
  await expect(page.getByTestId("rehearsal-one-to-one")).toBeVisible();
  const rehearsed = requests.slice(sentBefore).join("\n");
  expect(rehearsed).toContain("The new rota starts on Monday.");
  for (const secret of ["riya", "Shah", "bonuses", "Sales"]) expect(rehearsed).not.toContain(secret);
  await expectAccessible(page);
  await page.goto(`${changeUrl}/plan`);

  // A failed call falls back to the plan drafted without AI.
  mode = "fail";
  await page.getByRole("button", { name: "Draft with AI" }).click();
  await expect(page.getByTestId("change-plan-status")).toContainText("the plan without AI is shown");
  await expect(page.getByTestId("change-plan-item").filter({ has: page.locator('input[value="Win support from Priya Shah"]') })).toHaveCount(1);
  mode = "ok";
});

test("the impact page can add an AI summary of what moved, sending only the shown sentences", async ({ page }) => {
  const owner = uniqueEmail("ai-impact");
  await signUp(page, owner, "AI Impact Co");
  const sql = db();
  try {
    const [{ organization_id: orgId }] = await sql`select organization_id from "user" where email = ${owner}`;
    const [c] = await sql`insert into change (org_id, name, start_date) values (${orgId}, 'New rota', '2026-06-01') returning id`;
    const [m] = await sql`insert into adoption_measure (org_id, change_id, name, unit, target) values (${orgId}, ${c.id}, 'App use', '%', 80) returning id`;
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
    await sql`insert into adoption_value (measure_id, recorded_on, value) values (${m.id}, ${daysAgo(90)}, 40), (${m.id}, ${daysAgo(20)}, 75)`;
  } finally {
    await sql.end();
  }
  // No key: the plain sentences are the summary.
  await page.goto("/dashboard/impact");
  await expect(page.getByTestId("impact-moved")).toContainText("App use");
  await expect(page.getByRole("button", { name: "Write a summary" })).toHaveCount(0);

  await page.goto("/dashboard/settings");
  await page.locator("#ai-provider").selectOption("openai-compatible");
  await page.locator("#ai-base-url").fill(baseUrl);
  await page.locator("#ai-model").fill("fake-model");
  await page.locator("#ai-key").fill("sk-fake-key-123456");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "won't be shown again" })).toBeVisible();

  mode = "ok";
  requests.length = 0;
  await page.goto("/dashboard/impact");
  await page.getByRole("button", { name: "Write a summary" }).click();
  await expect(page.getByTestId("impact-summary")).toContainText("App use climbed steadily and is close to target.");
  await expect(page.getByTestId("impact-summary")).toContainText("Written by your AI provider");
  const sent = requests.join("\n");
  expect(sent).toContain("75% against a target of 80%");
  expect(sent).not.toContain(owner);
  await expectAccessible(page);

  // A failing AI falls back to Talentz's own sentences.
  mode = "fail";
  await page.getByRole("button", { name: "Write it again" }).click();
  await expect(page.getByTestId("impact-summary")).toContainText("The AI couldn't help just now");
  await expect(page.getByTestId("impact-summary")).toContainText("App use is at 75%");
  mode = "ok";
});

test("the org's AI drafts a translation, and nobody can choose it until someone fluent has checked it", async ({ page }) => {
  await signUp(page, uniqueEmail("ai-lang"), "AI Idiomas Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Draft pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");
  await page.goto(`${base}/languages`);
  await page.getByLabel("Add a language").selectOption("es");
  await page.getByRole("button", { name: "Add and translate" }).click();
  const fields = page.getByRole("textbox", { name: "In Spanish" });
  await expect(fields.first()).toBeEnabled();
  // No key, no button.
  await expect(page.getByRole("button", { name: /with AI/ })).toHaveCount(0);

  await page.goto("/dashboard/settings");
  await page.locator("#ai-provider").selectOption("openai-compatible");
  await page.locator("#ai-base-url").fill(baseUrl);
  await page.locator("#ai-model").fill("fake-model");
  await page.locator("#ai-key").fill("sk-fake-key-123456");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "won't be shown again" })).toBeVisible();

  await page.goto(`${base}/languages/es`);
  await expect(fields.first()).toBeEnabled();
  await fields.first().fill("Pulso");
  // The template's own first translation, emptied for the AI to write instead.
  await fields.nth(1).fill("");
  await page.getByRole("button", { name: "Draft the empty lines with AI" }).click();
  await expect(page.locator("#translation-status")).toContainText("The AI wrote");
  // The draft panel has gone, so the keyboard moves to what happened.
  await expect(page.locator("#translation-status")).toBeFocused();
  await expect(fields.first()).toHaveValue("Pulso");
  await expect(fields.nth(1)).toHaveValue("Frase 1");
  await expect(page.getByText("Drafted by AI, not checked by a person yet.").first()).toBeVisible();
  await expect(page.getByTestId("translation-state")).toContainText("written by AI");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(page.locator("#translation-status")).toContainText("Tick the box");
  await expect(page.locator("#fluent-check")).toBeFocused();
  await page.locator("#fluent-check").check();
  await page.getByRole("button", { name: "Save and mark as reviewed" }).click();
  await expect(page.getByTestId("translation-state")).toContainText("Reviewed. People can choose it.");
  await expect(page.getByText("Drafted by AI")).toHaveCount(0);
});
