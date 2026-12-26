import { redact, redactor } from "./redact";
import { describe, expect, it, vi } from "vitest";
import type { CompetencyScore } from "@/lib/scoring/score";
import { type AiClient, clientFor, openAiCompatibleClient, parseJson } from "./provider";
import { validateAiSettings } from "./settings";
import { draftChangePlanWithAi, draftPlanWithAi, suggestActionsPrompt, suggestActionsWithAi, writeThemes } from "./write";

const stub = (answer: unknown) => {
  const completeJson = vi.fn<AiClient["completeJson"]>(async () => (typeof answer === "string" ? answer : JSON.stringify(answer)));
  return { client: { completeJson } satisfies AiClient, completeJson };
};

const comments = [
  { question: "What would help?", text: "Sarah never replies to email" },
  { question: "What would help?", text: "Too many meetings" },
  { question: "What would help?", text: "More training please" },
];

describe("writeThemes", () => {
  it("sends comments with names removed and maps quotes back to the original text", async () => {
    const { client, completeJson } = stub({
      themes: [
        { name: "Communication", summary: "Replies are slow.", commentIds: [1, 2, 99], quoteIds: [1] },
        { name: "Growth", summary: "People want training.", commentIds: [3], quoteIds: [] },
        { name: "", summary: "dropped", commentIds: [1], quoteIds: [] },
      ],
    });
    const themes = await writeThemes(client, comments, redactor(["sarah"]));
    const sent = completeJson.mock.calls[0][0].prompt;
    expect(sent).not.toContain("Sarah");
    expect(sent).toContain("[1] (What would help?) [name] never replies to email");
    expect(themes).toEqual([
      { name: "Communication", summary: "Replies are slow.", count: 2, quotes: ["Sarah never replies to email"] },
      { name: "Growth", summary: "People want training.", count: 1, quotes: ["More training please"] },
    ]);
  });

  it("fails on unusable answers, errors and slow answers", async () => {
    await expect(writeThemes(stub("not json").client, comments)).rejects.toThrow("valid JSON");
    await expect(writeThemes(stub({ themes: [] }).client, comments)).rejects.toThrow("no usable themes");
    const failing: AiClient = { completeJson: async () => Promise.reject(new Error("503")) };
    await expect(writeThemes(failing, comments)).rejects.toThrow("503");
    const slow: AiClient = { completeJson: () => new Promise(() => {}) };
    await expect(writeThemes(slow, comments, redact, 50)).rejects.toThrow("too long");
  });
});

const comp = (name: string, mean: number, target: number | null): CompetencyScore => ({
  competencyId: name,
  name,
  target,
  mean,
  gap: target === null ? null : Math.round((target - mean) * 100) / 100,
  rated: 5,
  dontKnow: 0,
  distribution: [0, 0, 0, 0, 0],
  items: [],
});

describe("draftPlanWithAi", () => {
  it("sends only overall scores and themes, and checks the answer", async () => {
    const { client, completeJson } = stub({
      items: [{ title: "Clarify priorities", detail: "Scored 2.8 against 4." }, { title: " ", detail: "" }],
    });
    const input = { name: "Pulse", sectionLabel: "theme", competencies: [comp("Clarity", 2.8, 4)], themes: [{ name: "Workload", count: 4 }, { name: "Pay", count: 5 }] };
    await expect(draftPlanWithAi(client, input)).rejects.toThrow("no usable plan");
    const prompt = completeJson.mock.calls[0][0].prompt;
    expect(prompt).toContain("- Clarity: average 2.80, target 4.00, gap 1.20");
    // Plans go to leaders, who only see theme counts of 5 or more.
    expect(prompt).toContain("- Workload (fewer than 5)");
    expect(prompt).toContain("- Pay (5)");

    const good = stub({ items: [{ title: "Clarify priorities", detail: "Scored 2.8 against 4." }] });
    expect(await draftPlanWithAi(good.client, input)).toEqual({
      items: [{ title: "Clarify priorities", detail: "Scored 2.8 against 4." }],
    });
  });
});

describe("openAiCompatibleClient", () => {
  it("posts to chat completions with the key and reads the answer", async () => {
    const fetcher = vi.fn(async () => Response.json({ choices: [{ message: { content: '{"ok":true}' } }] }));
    const client = openAiCompatibleClient("https://api.example.com/v1/", "sk-1", "m-1", fetcher as unknown as typeof fetch);
    expect(await client.completeJson({ system: "s", prompt: "p", schema: {} })).toBe('{"ok":true}');
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-1");
    expect(JSON.parse(init.body as string).model).toBe("m-1");
  });

  it("throws on an error status", async () => {
    const fetcher = async () => new Response("no", { status: 401 });
    const client = openAiCompatibleClient("https://x.io", "k", "m", fetcher as typeof fetch);
    await expect(client.completeJson({ system: "s", prompt: "p", schema: {} })).rejects.toThrow("401");
  });
});

describe("clientFor", () => {
  const answer = () => Response.json({ choices: [{ message: { content: "{}" } }] });
  const call = async (settings: Parameters<typeof clientFor>[0]) => {
    const fetcher = vi.fn(async () => answer());
    vi.stubGlobal("fetch", fetcher);
    try {
      await clientFor(settings).completeJson({ system: "s", prompt: "p", schema: { type: "object" } });
    } finally {
      vi.unstubAllGlobals();
    }
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    return { url, body: JSON.parse(init.body as string), headers: init.headers as Record<string, string> };
  };

  it("sends ChatGPT requests to OpenAI with the default model and a JSON schema", async () => {
    const { url, body, headers } = await call({ provider: "openai", baseUrl: null, model: null, apiKey: "sk-o" });
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(headers.authorization).toBe("Bearer sk-o");
    expect(body.model).toBe("gpt-6.2-sol");
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: { name: "answer", schema: { type: "object" }, strict: true } });
  });

  it("sends Gemini requests to Google's OpenAI-compatible address, never a saved address", async () => {
    const { url, body } = await call({ provider: "gemini", baseUrl: "https://evil.example", model: "gemini-4-argon", apiKey: "g" });
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(body.model).toBe("gemini-4-argon");
    expect(body.response_format.type).toBe("json_schema");
  });

  it("asks DeepSeek and other services for plain JSON", async () => {
    const deepseek = await call({ provider: "deepseek", baseUrl: null, model: null, apiKey: "d" });
    expect(deepseek.url).toBe("https://api.deepseek.com/chat/completions");
    expect(deepseek.body).toMatchObject({ model: "deepseek-flash", response_format: { type: "json_object" } });
    const other = await call({ provider: "openai-compatible", baseUrl: "https://llm.example/v1", model: "m", apiKey: "k" });
    expect(other.url).toBe("https://llm.example/v1/chat/completions");
    expect(other.body.response_format).toEqual({ type: "json_object" });
  });
});

describe("parseJson", () => {
  it("accepts a fenced answer", () => expect(parseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 }));
});

describe("validateAiSettings", () => {
  it("turns AI off", () => expect(validateAiSettings({ provider: "none" }, true)).toEqual({ ok: true, off: true }));

  it("needs a key unless one is saved", () => {
    expect(validateAiSettings({ provider: "anthropic", apiKey: "" }, false)).toMatchObject({ ok: false });
    expect(validateAiSettings({ provider: "anthropic", apiKey: "" }, true)).toMatchObject({ ok: true, apiKey: null });
    expect(validateAiSettings({ provider: "anthropic", apiKey: " sk-a " }, false)).toMatchObject({ ok: true, apiKey: "sk-a", baseUrl: null });
  });

  it("needs only a key for ChatGPT, Gemini and DeepSeek", () => {
    for (const provider of ["openai", "gemini", "deepseek"]) {
      expect(validateAiSettings({ provider, apiKey: "k", baseUrl: "https://evil.example", model: " " }, false)).toEqual({
        ok: true,
        off: false,
        provider,
        baseUrl: null,
        model: null,
        apiKey: "k",
      });
    }
    expect(validateAiSettings({ provider: "gemini", apiKey: "", model: "gemini-4-argon" }, true)).toMatchObject({ ok: true, model: "gemini-4-argon" });
    expect(validateAiSettings({ provider: "gemini", apiKey: "" }, false)).toMatchObject({ ok: false });
    expect(validateAiSettings({ provider: "grok", apiKey: "k" }, false)).toMatchObject({ ok: false });
  });

  it("needs an https address and a model for OpenAI-compatible services", () => {
    const base = { provider: "openai-compatible", apiKey: "k", model: "deepseek-chat" };
    vi.stubEnv("AI_ALLOW_HTTP_BASE_URL", "");
    expect(validateAiSettings({ ...base, baseUrl: "http://10.0.0.1/v1" }, false)).toMatchObject({ ok: false });
    vi.stubEnv("AI_ALLOW_HTTP_BASE_URL", "on");
    expect(validateAiSettings({ ...base, baseUrl: "http://127.0.0.1:9/v1" }, false)).toMatchObject({ ok: true });
    // Internal addresses are refused unless the local-testing switch is on, even over https.
    vi.stubEnv("AI_ALLOW_HTTP_BASE_URL", "");
    for (const baseUrl of ["https://169.254.169.254/v1", "https://10.0.0.1/v1", "https://localhost/v1", "https://[::1]/v1"]) {
      expect(validateAiSettings({ ...base, baseUrl }, false)).toMatchObject({ ok: false });
    }
    vi.stubEnv("AI_ALLOW_HTTP_BASE_URL", "on");
    expect(validateAiSettings({ ...base, baseUrl: "https://localhost:11434/v1" }, false)).toMatchObject({ ok: true });
    vi.unstubAllEnvs();
    expect(validateAiSettings({ ...base, baseUrl: "nonsense" }, false)).toMatchObject({ ok: false });
    expect(validateAiSettings({ ...base, model: "", baseUrl: "https://api.deepseek.com/v1" }, false)).toMatchObject({ ok: false });
    expect(validateAiSettings({ ...base, baseUrl: "https://api.deepseek.com/v1/" }, false)).toMatchObject({
      ok: true,
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
    });
  });
});

describe("draftChangePlanWithAi", () => {
  const changeInputs = {
    goLiveDate: "2027-02-01",
    readiness: { round: "Baseline", dimensions: [{ name: "Capacity", score: 2.4, target: 3.5 }], themes: [{ name: "Training", count: 4 }] },
    suggestions: new Map<string, string[]>(),
    stakeholders: [
      { name: "Priya Shah, Sales director", group: "Sales", influence: 5, support: 1, action: "Lunch with Priya", actionOwner: "Kim" },
      { name: "Head of Ops", group: "Ops", influence: 5, support: 5, action: null, actionOwner: null },
    ],
    adoption: [{ name: "Teams using the rota", unit: "%", target: 80, latest: 41 }],
  };

  it("sends figures and stakeholder positions only, never names, actions or owners", async () => {
    const { client, completeJson } = stub({
      items: [
        { stage: "sustain", title: "Measure again", detail: "After go-live." },
        { stage: "prepare", title: "Meet Stakeholder 1", detail: "Very high influence." },
        { stage: "sometime", title: "Dropped", detail: "x" },
      ],
    });
    const plan = await draftChangePlanWithAi(client, "New rota", changeInputs);
    // The action about a stakeholder is marked, so the report can leave it out with the map.
    expect(plan.items.map((i) => [i.stage, i.title, i.stakeholder ?? false])).toEqual([
      ["prepare", "Meet Stakeholder 1", true],
      ["sustain", "Measure again", false],
    ]);
    const sent = completeJson.mock.calls[0][0].prompt;
    expect(sent).toContain("- Capacity: average 2.40, target 3.50");
    expect(sent).toContain("- Training (fewer than 5)");
    expect(sent).toContain("- Stakeholder 1: very high influence, resisting");
    expect(sent).toContain("- Teams using the rota: latest 41, target 80 (%)");
    for (const secret of ["Priya", "Shah", "director", "Lunch", "Kim", "Head of Ops", "Sales"]) expect(sent).not.toContain(secret);

    await expect(draftChangePlanWithAi(stub({ items: [{ stage: "later", title: "x" }] }).client, "New rota", changeInputs)).rejects.toThrow("no usable plan");
  });

  it("takes stakeholder names out of labels even where the usual checks miss them", async () => {
    const { client, completeJson } = stub({ items: [{ stage: "prepare", title: "Meet early" }] });
    const inputs = {
      ...changeInputs,
      adoption: [{ name: "kim's dashboard logins", unit: null, target: 10, latest: 2 }],
    };
    await draftChangePlanWithAi(client, "Shah rota", inputs);
    const sent = completeJson.mock.calls[0][0].prompt;
    expect(sent).toContain("[name]'s dashboard logins");
    for (const secret of ["Priya", "Shah", "kim"]) expect(sent).not.toContain(secret);
  });
});

describe("suggestActionsWithAi", () => {
  const input = { competency: "Coaching", currentLevel: 2, targetLevel: 4, jobTitle: "Team  lead" };

  it("sends only the competency, levels and job title", () => {
    expect(suggestActionsPrompt(input)).toBe(
      "Competency: Coaching\nLevel now: 2 of 5. Level to aim for: 4 of 5 (1 is just starting, 5 could teach others).\nJob title: Team lead",
    );
    expect(suggestActionsPrompt({ ...input, jobTitle: null })).toContain("No job title given.");
  });

  it("keeps only usable actions, at most five, and throws when none are", async () => {
    const { client } = stub({
      actions: [
        { text: "Coach one person a week", kind: "on_the_job" },
        { text: "", kind: "learning" },
        { text: "Go fishing", kind: "holiday" },
        ...Array.from({ length: 6 }, (_, n) => ({ text: `Read book ${n}`, kind: "learning" })),
      ],
    });
    const actions = await suggestActionsWithAi(client, input);
    expect(actions).toHaveLength(5);
    expect(actions[0]).toEqual({ text: "Coach one person a week", kind: "on_the_job" });
    await expect(suggestActionsWithAi(stub({ actions: [{ text: "x", kind: "nope" }] }).client, input)).rejects.toThrow("no usable actions");
    await expect(suggestActionsWithAi(stub("not json").client, input)).rejects.toThrow();
  });
});
