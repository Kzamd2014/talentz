/**
 * Makes the home page explainer video: `npm run video`.
 *
 * 1. Makes the synthetic voice for each scene in src/content/explainer.ts
 *    (scripts/explainer/voice.py, Kokoro, offline), and times the scenes to it.
 * 2. Opens the real pages of a demo site (DEMO_MODE=on) in Chromium and draws
 *    each scene frame by frame: camera moves, phrases and animated charts
 *    (what happens is in scenes.ts, how it is drawn is in stage.ts).
 * 3. Makes quiet background music that follows the scenes (music.py,
 *    generated, no download), joins picture, voice and music with ffmpeg, and
 *    writes WebVTT captions and a poster image into public/explainer/.
 *
 * Needs a running demo build, Python 3 with kokoro-onnx and soundfile, and
 * ffmpeg. See docs/explainer-video.md.
 */
import { execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { type Browser, type BrowserContext, chromium, type Page } from "@playwright/test";
import { EXPLAINER_FILES, EXPLAINER_SCENES } from "../../src/content/explainer";
import { buildCues, toWebVtt } from "../../src/lib/explainer/captions";
import { type PageKey, SCENES } from "./scenes";
import { installStage } from "./stage";

const ROOT = resolve(import.meta.dirname, "../..");
const BASE_URL = (process.env.EXPLAINER_URL ?? "http://localhost:3000").replace(/\/$/, "");
const CACHE = resolve(ROOT, process.env.EXPLAINER_CACHE ?? ".cache/explainer");
const PYTHON = process.env.PYTHON ?? "python3";
/** For trying things out: only these scenes (ids, comma separated), written to the cache folder. */
const ONLY = process.env.EXPLAINER_ONLY?.split(",");
const WORK = join(CACHE, "work");
const OUT = ONLY ? join(CACHE, "try") : join(ROOT, "public");
const PLAYED = EXPLAINER_SCENES.filter((s) => !ONLY || ONLY.includes(s.id));

// Kokoro voice model (Apache 2.0) packaged for kokoro-onnx (MIT).
const MODEL_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0";
const MODEL_FILES = ["kokoro-v1.0.onnx", "voices-v1.0.bin"];

const FPS = 30;
const VIEWPORT = { width: 1280, height: 720 };
const SCALE = 1.5; // 1920 x 1080 frames
/** One beat of the music (BEAT in music.py), in seconds. Scenes start on a beat. */
const BEAT = 60 / 84;
/** Quiet before and after each scene's voice, at least, in seconds. */
const LEAD = 0.3;
const TAIL = 0.45;

async function download(name: string) {
  const path = join(CACHE, name);
  if (existsSync(path)) return path;
  console.log(`Downloading ${name}…`);
  const res = await fetch(`${MODEL_URL}/${name}`);
  if (!res.ok || !res.body) throw new Error(`Could not download ${name}: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${path}.part`));
  execFileSync("mv", [`${path}.part`, path]);
  return path;
}

/** Voice files and their lengths in seconds, by scene id. */
async function makeVoice(): Promise<Record<string, number>> {
  const [model, voices] = await Promise.all(MODEL_FILES.map(download));
  const linesPath = join(WORK, "lines.json");
  writeFileSync(linesPath, JSON.stringify(PLAYED.map((s) => ({ id: s.id, text: s.narration }))));
  console.log("Making the voice…");
  const out = execFileSync(PYTHON, ["-I", join(ROOT, "scripts/explainer/voice.py"), linesPath, model, voices, WORK], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(out.trim().split("\n").at(-1)!);
}

const MARK =
  '<svg viewBox="0 0 32 32" width="64" height="64" aria-hidden="true"><line x1="8.5" y1="23.5" x2="19.1" y2="12.9" stroke="#b08cf5" stroke-width="3" stroke-linecap="round"/><circle cx="8.5" cy="23.5" r="5" fill="#b08cf5"/><circle cx="23" cy="9" r="5.5" fill="none" stroke="#f08a3e" stroke-width="3"/></svg>';

// ---------------------------------------------------------------------------
// The app pages the scenes show.

type Pages = Record<PageKey, string>;

const shown = (page: Page, role: "link" | "button", name: string | RegExp) =>
  page.getByRole(role, { name }).filter({ visible: true }).first();

async function startDemo(browser: Browser, button: string, landing: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(BASE_URL);
  await shown(page, "button", button).click();
  await page.waitForURL(`**${landing}`);
  return { context, page };
}

/** Starts a practitioner's and a manager's demo, and finds the pages to film. */
async function findPages(browser: Browser) {
  const { context, page } = await startDemo(browser, "Try it as a talent practitioner", "/dashboard");
  const href = async (at: string, name: string | RegExp) => {
    await page.goto(BASE_URL + at);
    return (await shown(page, "link", name).getAttribute("href"))!;
  };
  const sample = await href("/dashboard", /^Team pulse \(sample\)$/);
  const jordan = await href("/dashboard/feedback", "Jordan Lee");
  const review = await href("/dashboard/reviews", "Year-end talent review 2026");
  const lastReview = await href("/dashboard/reviews", "Year-end talent review 2025");

  // A new assessment, so its people page has fresh access codes to show.
  await page.goto(`${BASE_URL}/dashboard/assessments/new`);
  await page.getByRole("radio", { name: /Engagement pulse/ }).filter({ visible: true }).click();
  await page.locator("[name=name]").filter({ visible: true }).fill("Spring team pulse");
  await shown(page, "button", "Create draft").click();
  await page.waitForURL("**/questions");
  const draft = new URL(page.url()).pathname.replace(/\/questions$/, "");

  const manager = await startDemo(browser, "Try it as a manager", "/manager");
  const pages: Pages = {
    new: "/dashboard/assessments/new",
    people: `${draft}/people`,
    survey: `${sample}/preview`,
    results: `${sample}/results`,
    plan: `${sample}/plan`,
    feedback: `${jordan}/results`,
    grid: `${review}/grid`,
    fairness: `${lastReview}/fairness`,
    succession: "/dashboard/succession",
    impact: "/dashboard/impact",
    manager: "/manager",
  };
  const sessions = { practitioner: await context.storageState(), manager: await manager.context.storageState() };
  await context.close();
  await manager.context.close();
  return { pages, sessions };
}

/** The app refuses to be framed (X-Frame-Options); lift that for the stage's own frames only. */
async function allowFrames(context: BrowserContext) {
  await context.route(
    (url) => url.origin === BASE_URL,
    async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await route.fetch();
      const headers = { ...response.headers() };
      delete headers["x-frame-options"];
      delete headers["content-security-policy"];
      await route.fulfill({ response, headers });
    },
  );
}

/** Things to do on a page before the scene starts. */
async function prepare(page: Page, key: PageKey, nth: number) {
  const frame = page.locator(`iframe[data-page=${key}]`).nth(nth).contentFrame();
  if (key === "people") {
    // Pressed from inside the page: the stage's frames lie on top of each other.
    const press = (name: string) => frame.getByRole("button", { name }).dispatchEvent("click");
    await frame.getByLabel("Paste email addresses").fill("ana@example.com, Sales\nben@example.com, Sales\ncam@example.com, Operations");
    await press("Preview the messages");
    await frame.getByTestId("channel-preview").waitFor();
    if (nth === 0) {
      await press("Add codes");
      await frame.getByTestId("new-codes").waitFor();
    }
    // The page shows this computer's address; a real install shows its own.
    await frame.getByTestId("codes-panel").evaluate((el) => {
      const walk = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode;
        if (node.nodeValue?.includes("localhost")) node.nodeValue = node.nodeValue.replace(/localhost(:\d+)?/, "talentz.example.com");
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Drawing the scenes.

type Timed = { id: string; start: number; length: number; voiceAt: number; voice: number };

/** Scenes last as long as their voice, rounded up to a whole beat. */
function timeScenes(voice: Record<string, number>): Timed[] {
  let start = 0;
  return PLAYED.map((s) => {
    const last = s.id === PLAYED.at(-1)!.id;
    const needs = Math.max(LEAD + voice[s.id] + (last ? 2.5 : TAIL), SCENES[s.id]?.atLeast ?? 0);
    const length = Math.ceil(needs / BEAT) * BEAT;
    const timed = { id: s.id, start, length, voiceAt: start + LEAD, voice: voice[s.id] };
    start += length;
    return timed;
  });
}

const frameFile = (n: number) => join(WORK, "frames", `${String(n).padStart(6, "0")}.jpg`);

async function drawScene(browser: Browser, t: Timed, { pages, sessions }: Awaited<ReturnType<typeof findPages>>) {
  const scene = SCENES[t.id];
  if (!scene) throw new Error(`No scene "${t.id}" in scripts/explainer/scenes.ts`);
  const keys = [...new Set((scene.shots ?? []).map((s) => s.page))];
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    storageState: keys.includes("manager") ? sessions.manager : sessions.practitioner,
  });
  await allowFrames(context);
  // tsx wraps named functions in a __name() helper, which a page doesn't have.
  await context.addInitScript("globalThis.__name ??= (f) => f;");
  const page = await context.newPage();
  page.on("pageerror", (e) => console.warn(`  Page error in ${t.id}: ${e.message}`));
  await page.goto(`${BASE_URL}/code`);
  await page.evaluate(installStage, {
    scene,
    phrase: EXPLAINER_SCENES.find((s) => s.id === t.id)!.phrase,
    length: t.length,
    mark: MARK,
  });
  for (const frame of await page.locator("#stage iframe").all()) {
    const key = (await frame.getAttribute("data-page")) as PageKey;
    await frame.evaluate((el, src) => {
      const loaded = new Promise((r) => el.addEventListener("load", r, { once: true }));
      (el as HTMLIFrameElement).src = src;
      return loaded;
    }, BASE_URL + pages[key]);
  }
  for (const key of keys) {
    for (let n = 0; n < (await page.locator(`iframe[data-page=${key}]`).count()); n++) await prepare(page, key, n);
  }
  // Loading placeholders gone, charts drawn, fonts in.
  await page.waitForFunction(() =>
    [...document.querySelectorAll("iframe")].every((f) => {
      const doc = f.contentDocument!;
      return doc.querySelector("main") && ![...doc.querySelectorAll('[data-testid="page-skeleton"]')].some((el) => el.checkVisibility());
    }),
  );
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    await document.fonts.ready;
    (window as unknown as { stage: { ready(): void } }).stage.ready();
  });
  const cdp = await context.newCDPSession(page);
  const first = Math.round(t.start * FPS);
  const count = Math.round((t.start + t.length) * FPS) - first;
  for (let i = 0; i < count; i++) {
    await page.evaluate((at) => (window as unknown as { stage: { draw(t: number): void } }).stage.draw(at), i / FPS);
    const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true });
    writeFileSync(frameFile(first + i), Buffer.from(shot.data, "base64"));
  }
  await context.close();
  console.log(`Drew ${t.id} (${t.length.toFixed(1)}s from ${t.start.toFixed(1)}s)`);
}

async function draw(scenes: Timed[]) {
  rmSync(join(WORK, "frames"), { recursive: true, force: true });
  mkdirSync(join(WORK, "frames"), { recursive: true });
  const launch = process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {};
  const browser = await chromium.launch(launch);
  const found = await findPages(browser);
  // Longest first, a few at a time.
  const queue = [...scenes].sort((a, b) => b.length - a.length);
  const workers = Array.from({ length: Math.max(1, Math.min(4, availableParallelism() - 1)) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await drawScene(browser, next, found);
  });
  await Promise.all(workers);
  await browser.close();
}

// ---------------------------------------------------------------------------

function encode(scenes: Timed[]) {
  mkdirSync(join(OUT, "explainer"), { recursive: true });

  // The music sits well under the voice (about 20 dB, WCAG 1.4.7) and dips
  // further while someone speaks.
  const duration = scenes.at(-1)!.start + scenes.at(-1)!.length;
  const music = join(WORK, "music.wav");
  const sections = JSON.stringify(scenes.map((s) => ({ start: s.start, mood: SCENES[s.id].mood })));
  execFileSync(PYTHON, ["-I", join(ROOT, "scripts/explainer/music.py"), duration.toFixed(3), sections, music], { stdio: "inherit" });
  const musicInput = scenes.length + 1;
  const delays = scenes.map((s, i) => `[${i + 1}:a]adelay=${Math.round(s.voiceAt * 1000)}:all=1[a${i}]`).join(";");
  const mix = [
    `${delays};${scenes.map((_, i) => `[a${i}]`).join("")}amix=inputs=${scenes.length}:normalize=0,` +
      `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,apad,asplit[voice][key]`,
    `[${musicInput}:a]aresample=48000,loudnorm=I=-32:TP=-9,aresample=48000[bed]`,
    `[bed][key]sidechaincompress=threshold=0.015:ratio=4:attack=80:release=900[ducked]`,
    `[voice][ducked]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.9[aout]`,
  ].join(";");

  const mp4 = join(OUT, EXPLAINER_FILES.video);
  console.log("Encoding…");
  execFileSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error",
      "-framerate", String(FPS), "-i", join(WORK, "frames", "%06d.jpg"),
      ...scenes.flatMap((s) => ["-i", join(WORK, `${s.id}.wav`)]),
      "-i", music,
      "-filter_complex", mix,
      "-map", "0:v", "-map", "[aout]",
      "-vf", "format=yuv420p",
      "-c:v", "libx264", "-preset", "slow", "-crf", "26",
      "-c:a", "aac", "-b:a", "128k", "-ar", "48000",
      "-t", duration.toFixed(3),
      "-movflags", "+faststart",
      mp4,
    ],
    { stdio: "inherit" },
  );

  // The poster is the title card, once its words are in.
  const title = scenes.find((s) => s.id === "intro") ?? scenes[0];
  execFileSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-i", frameFile(Math.round((title.start + 2) * FPS)), "-vf", "scale=1280:-1", "-q:v", "3", join(OUT, EXPLAINER_FILES.poster)],
    { stdio: "inherit" },
  );

  const cues = buildCues(
    scenes.map((s) => ({ text: EXPLAINER_SCENES.find((e) => e.id === s.id)!.narration, start: s.voiceAt, duration: s.voice })),
  );
  writeFileSync(join(OUT, EXPLAINER_FILES.captions), toWebVtt(cues));
  console.log(`Done: ${duration.toFixed(1)}s video in ${join(OUT, "explainer")}.`);
}

async function main() {
  mkdirSync(WORK, { recursive: true });
  const res = await fetch(BASE_URL).catch(() => null);
  if (!res?.ok) throw new Error(`Start a demo build (DEMO_MODE=on) at ${BASE_URL} first.`);
  const scenes = timeScenes(await makeVoice());
  await draw(scenes);
  encode(scenes);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
