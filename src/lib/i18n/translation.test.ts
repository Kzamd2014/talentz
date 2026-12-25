import { describe, expect, it } from "vitest";
import { commentLanguage } from "./detect";
import { applyAiDraft, applyEdits, linesToDraft, type Source, TRANSLATION_LIMITS, translationState } from "./translation";

const sources: Source[] = [
  { key: "title", kind: "title", text: "Pulse" },
  { key: "i:1", kind: "statement", text: "I have the tools I need." },
];
const done = { title: { from: "Pulse", text: "Pulso" }, "i:1": { from: "I have the tools I need.", text: "Tengo las herramientas que necesito." } };
const now = new Date();

describe("translationState", () => {
  it("is ready only when reviewed, complete and up to date", () => {
    expect(translationState(sources, done, now, false).ready).toBe(true);
    expect(translationState(sources, done, null, false).ready).toBe(false);
    expect(translationState(sources, { title: done.title }, now, false)).toMatchObject({ ready: false, missing: 1 });
    const edited = [sources[0], { ...sources[1], text: "I have every tool I need." }];
    expect(translationState(edited, done, now, false)).toMatchObject({ ready: false, changed: 1 });
    expect(translationState([], {}, now, false).ready).toBe(false);
  });

  it("does not take a language away over a new title once people are answering", () => {
    const renamed = [{ ...sources[0], text: "Winter pulse" }, sources[1]];
    expect(translationState(renamed, done, now, false).ready).toBe(false);
    expect(translationState(renamed, done, now, true).ready).toBe(true);
  });
});

describe("applyEdits", () => {
  it("saves a part-finished draft, tidies spaces and ignores unknown keys", () => {
    expect(applyEdits(sources, {}, { title: "  Pulso  de  equipo ", "i:9": "x", "i:1": 3 }, false)).toEqual({
      ok: true,
      content: { title: { from: "Pulse", text: "Pulso de equipo" } },
    });
  });

  it("needs every line before it counts as reviewed, and limits length", () => {
    const missing = applyEdits(sources, {}, { title: "Pulso" }, true);
    expect(missing.ok ? null : Object.keys(missing.errors)).toEqual(["i:1"]);
    const long = applyEdits(sources, {}, { title: "x".repeat(TRANSLATION_LIMITS.title + 1) }, false);
    expect(long.ok).toBe(false);
  });

  it("keeps the place for a 360 person's name", () => {
    const line: Source[] = [{ key: "i:1", kind: "statement", text: "{name} listens to concerns." }];
    for (const [text, ok] of [["{name} escucha.", true], ["Kim escucha.", false], ["{nombre} escucha.", false]] as const) {
      expect(applyEdits(line, {}, { "i:1": text }, false).ok, text).toBe(ok);
    }
    expect(applyEdits(sources, {}, { title: "Pulso de {name}" }, false).ok).toBe(false);
  });

  it("still shows a line as out of date after an unrelated draft save, until it is reviewed or rewritten", () => {
    const edited = [sources[0], { ...sources[1], text: "New words" }];
    const draft = applyEdits(edited, done, { title: "Pulso", "i:1": done["i:1"].text }, false);
    expect(draft.ok && draft.content["i:1"].from).toBe(sources[1].text);
    const reviewed = applyEdits(edited, done, {}, true);
    expect(reviewed.ok && reviewed.content["i:1"].from).toBe("New words");
  });

  it("remembers which words are the AI's until a person changes them", () => {
    const before = { ...done, title: { ...done.title, ai: true } };
    const same = applyEdits(sources, before, {}, false);
    expect(same.ok && same.content.title.ai).toBe(true);
    const changed = applyEdits(sources, before, { title: "Sondeo" }, false);
    expect(changed.ok && changed.content.title.ai).toBeUndefined();
  });
});

describe("AI drafts", () => {
  it("fills only empty and out-of-date lines, marked as the AI's", () => {
    const edited: Source[] = [sources[0], { ...sources[1], text: "New words" }, { key: "i:2", kind: "statement", text: "Third" }];
    const sent = linesToDraft(translationState(edited, done, null, false).rows);
    expect(sent.map((r) => r.key)).toEqual(["i:1", "i:2"]);
    const content = applyAiDraft(edited, done, sent, new Map([["title", "X"], ["i:1", "Palabras nuevas"], ["i:2", "Tercera"]]));
    expect(content.title).toEqual(done.title);
    expect(content["i:1"]).toEqual({ from: "New words", text: "Palabras nuevas", ai: true });
    expect(translationState(edited, content, null, false)).toMatchObject({ missing: 0, changed: 0, ai: 2, ready: false });
  });

  it("keeps what someone typed while the AI was writing", () => {
    const content = applyAiDraft(sources, done, [sources[1]], new Map([["i:1", "De la IA"]]));
    expect(content).toEqual(done);
  });

  it("stops being the AI's once a person has reviewed it", () => {
    const drafted = applyAiDraft(sources, {}, sources, new Map([["title", "Pulso"], ["i:1", "Tengo todo."]]));
    const reviewed = applyEdits(sources, drafted, {}, true);
    expect(reviewed.ok && translationState(sources, reviewed.content, now, false)).toMatchObject({ ai: 0, ready: true });
  });
});

describe("commentLanguage", () => {
  it.each([
    ["We need more time to plan the work.", "en"],
    ["More training", "en"],
    ["Meetings are too long and nobody listens", "en"],
    ["My manager supports me and gives regular feedback", "en"],
    ["Fewer meetings, please. We can't get anything done before lunch.", "en"],
    ["Necesitamos más tiempo para planificar y el equipo está cansado.", "es"],
    ["Mucho trabajo, poca gente", "es"],
    ["Demasiadas reuniones", "es"],
    ["Falta tiempo", "es"],
    ["Mi jefa me escucha y me apoya", "es"],
    ["Nous avons besoin de plus de temps pour les projets.", "fr"],
    ["Manque de temps", "fr"],
    ["Il y a trop de réunions et pas assez d'écoute", "fr"],
    ["Wir haben nicht genug Zeit für die Planung.", "de"],
    ["Zu viel Arbeit", "de"],
    ["Mein Chef hört nie zu", "de"],
    ["Não temos tempo para planejar e o trabalho é muito.", "pt-BR"],
    ["Muitas reuniões e pouca comunicação", "pt-BR"],
    ["我们需要更多时间来做计划。", "zh-Hans"],
    ["会议太多，没有时间工作", "zh-Hans"],
    ["نحتاج إلى مزيد من الوقت للتخطيط", "ar"],
    ["الاجتماعات كثيرة والمدير لا يستمع", "ar"],
  ])("%s is %s", (text, language) => expect(commentLanguage(text)).toBe(language));

  // Each of these filed under a language people can choose would show the one person who wrote it.
  it.each([
    "",
    "👍 10/10",
    "Marketing",
    // Spanish typed without accents reads like Portuguese.
    ...["Mas gente", "Mas dias de descanso", "Mas horas"],
    ...["Mamy za dużo spotkań i za mało czasu na pracę", "We hebben te veel vergaderingen en te weinig tijd voor het werk", "Avem prea multe ședințe și nu avem timp pentru muncă"],
    ...["Vi har for mange møder og ikke nok tid til arbejdet", "Abbiamo troppe riunioni e non c'è tempo per il lavoro", "Çok fazla toplantı var ve iş için zaman yok"],
    ...["Chúng tôi có quá nhiều cuộc họp và không có thời gian", "Can them nguoi", "Нам нужно больше времени", "Нам потрібно більше часу"],
    // Hindi in Latin letters, Tagalog, Pidgin, Dutch, Luxembourgish.
    ...["Time nahi hai", "Manager accha hai", "Hum ko more time chahiye", "Meetings are bahut zyada, kaam ke liye time nahi milta"],
    ...["Sana may more time", "Mabait ang manager, very supportive siya", "Oga no dey listen", "The manager no dey listen to us and work too much"],
    ...["Manager is super", "Prima manager", "Alles was in orde", "Mir brauchen méi Zäit"],
    // Catalan, Asturian, Galician, Haitian Creole, Papiamento.
    ...["El cap no escolta", "La gent no parla", "La comunicació amb la direcció es dolenta", "El meu cap no ens escolta mai i les reunions son massa llargues"],
    ...["El xefe nun escucha", "Falta persoal no equipo", "Necessitem més temps", "Li bon", "Nos tin mester di mas tempo"],
    ...["O meu xefe non escoita e as reunións son demasiado longas", "Non temos tempo para facer o traballo ben"],
    // Traditional Chinese, Cantonese, Japanese, Persian.
    ...["我們需要更多時間", "主管不聽意見", "多聽意見", "減少加班", "工作壓力大", "請加人", "冇时间", "残業多い", "人手不足", "もっと時間が必要です。"],
    ...["ما به زمان بیشتری نیاز داریم", "وقت كم است", "مدير خوب است"],
    // Two languages in one comment, even by a single word.
    ...["For mange meetings", "Super supportive ang manager and the team", "Manager is good, komunikasi is bad"],
    "We need more tiempo para el equipo and the work",
    "The team works well together and my manager listens to every one of us when we have a problem. Gracias a todos por el trabajo.",
    "The team works well together and my manager listens to every one of us when we have a problem. Obrigado a todos.",
  ])("%s can't be told, so it is never shown", (text) => expect(commentLanguage(text)).toMatch(/^x-/));
});
