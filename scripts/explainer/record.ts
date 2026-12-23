/**
 * Records the home page explainer video: `npm run video`.
 *
 * 1. Makes the synthetic voice for each scene in src/content/explainer.ts
 *    (scripts/explainer/voice.py, Kokoro, offline).
 * 2. Drives a demo site (DEMO_MODE=on) in Chromium, holding each scene for as
 *    long as its voice plays, and captures the screen.
 * 3. Makes quiet background music (scripts/explainer/music.py, generated, no
 *    download), and joins picture, voice and music with ffmpeg, and writes WebVTT captions timed to
 *    the voice and a poster image into public/explainer/.
 *
 * Needs a running demo build, Python 3 with kokoro-onnx and soundfile, and
 * ffmpeg. See docs/explainer-video.md.
 */
import { execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { chromium, type Locator, type Page } from "@playwright/test";
import { EXPLAINER_FILES, EXPLAINER_SCENES } from "../../src/content/explainer";
import { buildCues, toWebVtt } from "../../src/lib/explainer/captions";

const ROOT = resolve(import.meta.dirname, "../..");
const BASE_URL = (process.env.EXPLAINER_URL ?? "http://localhost:3000").replace(/\/$/, "");
const CACHE = resolve(ROOT, process.env.EXPLAINER_CACHE ?? ".cache/explainer");
const PYTHON = process.env.PYTHON ?? "python3";
const OUT = join(ROOT, "public");
const WORK = join(CACHE, "work");

// Kokoro voice model (Apache 2.0) packaged for kokoro-onnx (MIT).
const MODEL_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0";
const MODEL_FILES = ["kokoro-v1.0.onnx", "voices-v1.0.bin"];

/** Silence after each scene's voice before the next scene starts, in ms. */
const GAP_MS = 700;
const VIEWPORT = { width: 1280, height: 720 };
const SCALE = 1.5; // 1920 x 1080 frames

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  writeFileSync(linesPath, JSON.stringify(EXPLAINER_SCENES.map((s) => ({ id: s.id, text: s.narration }))));
  console.log("Making the voice…");
  const out = execFileSync(PYTHON, ["-I", join(ROOT, "scripts/explainer/voice.py"), linesPath, model, voices, WORK], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(out.trim().split("\n").at(-1)!);
}

// ---------------------------------------------------------------------------
// Things drawn over the app while recording: a pointer, and title cards.

/** Headless browsers draw no pointer, so draw one that follows the mouse. */
function pointerScript() {
  const draw = () => {
    if (document.getElementById("explainer-pointer")) return;
    const el = document.createElement("div");
    el.id = "explainer-pointer";
    el.innerHTML =
      '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 11.5-6.6.9 3.9 7.3-2.7 1.4-3.9-7.4L4 20z" fill="#1E1633" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const saved = JSON.parse(sessionStorage.getItem("explainer-pointer") ?? "[640,360]");
    Object.assign(el.style, {
      position: "fixed",
      left: `${saved[0]}px`,
      top: `${saved[1]}px`,
      zIndex: "2147483647",
      pointerEvents: "none",
      transition: "transform 120ms",
      filter: "drop-shadow(0 2px 3px rgb(0 0 0 / .25))",
    });
    document.documentElement.appendChild(el);
  };
  const move = (e: MouseEvent) => {
    const el = document.getElementById("explainer-pointer");
    if (!el) return;
    el.style.left = `${e.clientX - 3}px`;
    el.style.top = `${e.clientY - 2}px`;
    sessionStorage.setItem("explainer-pointer", JSON.stringify([e.clientX - 3, e.clientY - 2]));
  };
  addEventListener("mousemove", move, true);
  addEventListener("mousedown", () => {
    const el = document.getElementById("explainer-pointer");
    if (el) el.style.transform = "scale(.8)";
  }, true);
  addEventListener("mouseup", () => {
    const el = document.getElementById("explainer-pointer");
    if (el) el.style.transform = "";
  }, true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", draw);
  else draw();
}

/**
 * Reports when a page's gray loading placeholder comes and goes, so those
 * frames can be left out and the page before stays on screen instead.
 */
function loadingScript() {
  let last: boolean | null = null;
  const report = (window as unknown as { explainerLoading: (on: boolean, at: number) => void }).explainerLoading;
  const check = () => {
    const on = [...document.querySelectorAll('[data-testid="page-skeleton"]')].some((el) => el.checkVisibility());
    if (on !== last) report((last = on), Date.now() / 1000);
  };
  // As soon as the page changes: a busy page can paint a placeholder well before its next frame callback.
  new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "hidden", "class"] });
  const everyFrame = () => {
    check();
    requestAnimationFrame(everyFrame);
  };
  requestAnimationFrame(everyFrame);
}

const MARK =
  '<svg viewBox="0 0 32 32" width="64" height="64" aria-hidden="true"><line x1="8.5" y1="23.5" x2="19.1" y2="12.9" stroke="#b08cf5" stroke-width="3" stroke-linecap="round"/><circle cx="8.5" cy="23.5" r="5" fill="#b08cf5"/><circle cx="23" cy="9" r="5.5" fill="none" stroke="#f08a3e" stroke-width="3"/></svg>';

/** A full-screen card in the dark evergreen of the report cover. */
async function showCard(page: Page, html: string) {
  await page.evaluate(
    ({ html, mark }) => {
      document.getElementById("explainer-card")?.remove();
      const card = document.createElement("div");
      card.id = "explainer-card";
      card.innerHTML = `<div style="display:flex;align-items:center;gap:18px">${mark}<span style="font-family:var(--font-serif);font-size:56px;font-weight:600;letter-spacing:-.01em">Talentz</span></div>${html}`;
      Object.assign(card.style, {
        position: "fixed",
        inset: "0",
        zIndex: "2147483646",
        background: "#1E1633",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "0 120px",
        gap: "28px",
        transition: "opacity 600ms ease",
        fontFamily: "var(--font-sans)",
      });
      document.body.appendChild(card);
    },
    { html, mark: MARK },
  );
}

async function hideCard(page: Page) {
  await page.evaluate(() => {
    const card = document.getElementById("explainer-card");
    if (card) card.style.opacity = "0";
  });
  await sleep(650);
  await page.evaluate(() => document.getElementById("explainer-card")?.remove());
}

const headline = (text: string) =>
  `<p style="font-family:var(--font-serif);font-size:44px;line-height:1.15;max-width:900px;margin:0">${text}</p>`;
const subline = (text: string) =>
  `<p style="font-size:24px;color:#ddd3ef;margin:0;display:flex;align-items:center;gap:14px"><span style="width:44px;height:4px;border-radius:2px;background:#f08a3e"></span>${text}</p>`;

// ---------------------------------------------------------------------------
// Moving around the app like a person would.

const visible = (l: Locator) => l.filter({ visible: true }).first();

async function pointAt(page: Page, target: Locator) {
  const el = visible(target);
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (!box) throw new Error(`Nothing to point at: ${target}`);
  await page.mouse.move(box.x + Math.min(box.width / 2, 60), box.y + box.height / 2, { steps: 25 });
  await sleep(250);
}

async function click(page: Page, target: Locator) {
  await pointAt(page, target);
  await visible(target).click();
}

/** Scroll smoothly so the target sits near the top of the screen. */
async function scrollTo(target: Locator, block: ScrollLogicalPosition = "start") {
  await visible(target).evaluate((el, block) => {
    const top = el.getBoundingClientRect().top + scrollY - (block === "start" ? 40 : innerHeight / 3);
    window.scrollTo({ top, behavior: "smooth" });
  }, block);
  await sleep(1100);
}

async function scrollBy(page: Page, y: number) {
  await page.evaluate((y) => window.scrollBy({ top: y, behavior: "smooth" }), y);
  await sleep(1100);
}

async function go(page: Page, path: string) {
  await page.goto(BASE_URL + path);
  await page.getByRole("main").first().waitFor();
  await sleep(300);
}

// ---------------------------------------------------------------------------
// The scenes. Each runs while its voice plays; ids match src/content/explainer.ts.

type Ctx = { page: Page; links: Record<string, string> };

const SCENES: Record<string, (c: Ctx) => Promise<void>> = {
  async intro({ page }) {
    await sleep(5500);
    await hideCard(page);
  },
  async demo({ page }) {
    await sleep(600);
    await click(page, page.getByRole("button", { name: "Try it as a talent practitioner" }));
    await page.waitForURL("**/dashboard");
  },
  async dashboard({ page, links }) {
    for (const [name, pattern] of [
      ["sample", /^Team pulse \(sample\)$/],
      ["readiness", /^Scheduling readiness: mid-point \(sample\)$/],
    ] as const) {
      const href = await visible(page.getByRole("link", { name: pattern })).getAttribute("href");
      links[name] = href!;
    }
    await sleep(500);
    await pointAt(page, page.getByRole("link", { name: /See a finished report/ }));
    await sleep(700);
    await pointAt(page, page.getByRole("link", { name: /Make your own assessment/ }));
  },
  async create({ page }) {
    await click(page, page.getByRole("link", { name: "New assessment" }));
    await page.waitForURL("**/assessments/new");
    await sleep(600);
    await click(page, page.getByRole("radio", { name: /Engagement pulse/ }));
    await sleep(500);
    const name = visible(page.locator("#name, [name=name]"));
    await scrollTo(name, "center");
    await click(page, name);
    await name.pressSequentially("Spring team pulse", { delay: 55 });
    await sleep(300);
    await click(page, page.getByRole("button", { name: "Create draft" }));
    await page.waitForURL("**/questions");
    await sleep(1200);
    await scrollBy(page, 320);
  },
  async invite({ page }) {
    await click(page, page.getByRole("link", { name: "People and links" }));
    await page.waitForURL("**/people");
    await visible(page.getByTestId("codes-panel")).waitFor();
    // The page shows this computer's address; a real install shows its own.
    await page.getByTestId("codes-panel").filter({ visible: true }).evaluate((el) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode;
        if (node.nodeValue?.includes("localhost")) node.nodeValue = node.nodeValue.replace(/localhost(:\d+)?/, "talentz.example.com");
      }
    });
    await sleep(500);
    const box = visible(page.getByLabel("Paste email addresses"));
    await scrollTo(box, "center");
    await click(page, box);
    await box.pressSequentially("ana@example.com, Sales\nben@example.com, Sales\ncam@example.com, Operations", {
      delay: 28,
    });
    await click(page, page.getByRole("button", { name: "Add people" }));
    await visible(page.getByTestId("add-summary")).waitFor();
    await sleep(500);
    await scrollTo(page.getByRole("heading", { name: /^Invited/ }));
  },
  async reach({ page }) {
    await scrollTo(page.getByRole("heading", { name: "Access codes" }));
    await click(page, page.getByRole("button", { name: "Add codes" }));
    await visible(page.getByTestId("new-codes")).waitFor();
    await pointAt(page, page.getByRole("button", { name: "Print code cards" }));
    await sleep(900);
    await scrollTo(page.getByRole("heading", { name: "Team channel" }));
    await click(page, page.getByRole("button", { name: "Preview the messages" }));
    await visible(page.getByTestId("channel-preview")).waitFor();
  },
  async survey({ page, links }) {
    await go(page, `${links.sample}/preview`);
    await sleep(1200);
    await scrollTo(page.getByRole("heading", { name: "Clarity" }));
    const statements = page.locator("main fieldset").filter({ visible: true });
    for (const [i, answer] of [
      [0, "Agree"],
      [1, "Strongly agree"],
      [2, "Neither agree nor disagree"],
    ] as const) {
      await click(page, statements.nth(i).getByText(answer, { exact: true }));
      await sleep(400);
    }
  },
  async results({ page, links }) {
    await go(page, `${links.sample}/results`);
    await sleep(2500);
    await scrollTo(page.getByRole("heading", { name: "Gap analysis" }));
    await sleep(3500);
    await scrollTo(page.getByRole("heading", { name: "Comment themes" }));
  },
  async plan({ page, links }) {
    await go(page, `${links.sample}/plan`);
    await sleep(2500);
    await scrollBy(page, 360);
    await sleep(800);
    await go(page, `${links.sample}/results`);
    await pointAt(page, page.getByRole("button", { name: "Save as PDF" }));
  },
  async rerun({ page, links }) {
    await go(page, `${links.sample}`);
    await scrollTo(page.getByRole("heading", { name: "Run it again" }), "center");
    await pointAt(page, page.getByRole("button", { name: /Start round 2/ }));
    await sleep(1200);
    await go(page, `${links.readiness}/readiness`);
    await sleep(600);
    await scrollTo(page.getByRole("heading", { name: /How readiness moved/ }));
  },
  async feedback360({ page }) {
    await click(page, page.getByRole("navigation").getByRole("link", { name: "360 feedback" }));
    await page.waitForURL("**/dashboard/feedback");
    await sleep(900);
    await click(page, page.getByRole("link", { name: "Jordan Lee" }));
    await page.waitForURL("**/assessments/*");
    await click(page, page.getByRole("link", { name: "Results", exact: true }));
    await page.waitForURL("**/results");
    await sleep(2500);
    await scrollTo(page.getByRole("heading", { name: "By competency" }));
    await sleep(2500);
    await scrollTo(page.getByRole("heading", { name: /^Change since round 1/ }));
  },
  async talent({ page }) {
    await click(page, page.getByRole("navigation").getByRole("link", { name: "Talent reviews" }));
    await page.waitForURL("**/dashboard/reviews");
    await sleep(700);
    await click(page, page.getByRole("link", { name: "Year-end talent review 2026" }));
    await page.waitForURL("**/reviews/*");
    await sleep(1200);
    await click(page, page.getByRole("link", { name: "See the 9-box grid and report" }));
    await page.waitForURL("**/grid");
    await sleep(800);
    await scrollTo(page.getByRole("heading", { name: "The grid" }));
    await sleep(4500);
    await scrollTo(page.getByRole("heading", { name: /^Movement since/ }));
    await sleep(1500);
    await scrollTo(page.getByRole("heading", { name: "Suggested next steps" }));
  },
  async fairness({ page }) {
    await click(page, page.getByRole("navigation").getByRole("link", { name: "Talent reviews" }));
    await page.waitForURL("**/dashboard/reviews");
    await click(page, page.getByRole("link", { name: "Year-end talent review 2025" }));
    await page.waitForURL("**/reviews/*");
    await click(page, page.getByRole("link", { name: "Fairness check" }));
    await page.waitForURL("**/fairness");
    await sleep(700);
    await scrollTo(page.getByRole("heading", { name: "By Working pattern" }), "center");
    await sleep(3000);
    await click(page, page.getByRole("navigation").getByRole("link", { name: "360 feedback" }));
    await page.waitForURL("**/dashboard/feedback");
    await pointAt(page, page.getByRole("main").getByRole("link", { name: "Fairness check" }));
  },
  async succession({ page }) {
    await click(page, page.getByRole("navigation").getByRole("link", { name: "Succession" }));
    await page.waitForURL("**/dashboard/succession");
    await sleep(2500);
    await click(page, page.getByRole("link", { name: "Operations manager" }));
    await page.waitForURL("**/succession/*");
    await sleep(800);
  },
  async impact({ page }) {
    await click(page, page.getByRole("navigation").getByRole("link", { name: "Impact" }));
    await page.waitForURL("**/dashboard/impact");
    await sleep(2000);
    await scrollTo(page.getByRole("heading", { name: "Over time" }));
    await sleep(1500);
    await scrollTo(page.getByRole("heading", { name: "Share with leaders" }));
    const label = visible(page.getByLabel("Who is it for?"));
    await click(page, label);
    await label.pressSequentially("Leadership team", { delay: 50 });
    await pointAt(page, page.getByRole("button", { name: "Make link" }));
  },
  async manager({ page }) {
    await page.context().clearCookies();
    await go(page, "/");
    await click(page, page.getByRole("button", { name: "Try it as a manager" }));
    await page.waitForURL("**/manager");
    await sleep(1500);
    await scrollBy(page, 300);
  },
  async outro({ page }) {
    await showCard(
      page,
      headline("Free and open source.") +
        subline("Try the demo, or run it yourself: github.com/Kzamd2014/talentz"),
    );
  },
};

// ---------------------------------------------------------------------------

type Frame = { file: string; time: number };

async function record(voice: Record<string, number>) {
  const browser = await chromium.launch(
    process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  );
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE, reducedMotion: "no-preference" });
  const loading: { on: boolean; at: number }[] = [];
  await context.exposeFunction("explainerLoading", (on: boolean, at: number) => void loading.push({ on, at }));
  // tsx wraps named functions in a __name() helper, which a page doesn't have:
  // without this, the scripts below stop at once with "__name is not defined".
  await context.addInitScript("globalThis.__name ??= (f) => f;");
  await context.addInitScript(loadingScript);
  await context.addInitScript(pointerScript);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.warn(`  Page error: ${e.message}`));
  await go(page, "/");
  await page.evaluate(() => document.fonts.ready);
  await showCard(
    page,
    headline("Find out how your team is really doing, then show what changed.") +
      subline("Take the tour"),
  );
  await sleep(500);

  // Capture frames as they are painted, with their times.
  const frameDir = join(WORK, "frames");
  rmSync(frameDir, { recursive: true, force: true });
  mkdirSync(frameDir, { recursive: true });
  const frames: Frame[] = [];
  const cdp = await context.newCDPSession(page);
  cdp.on("Page.screencastFrame", (f) => {
    const file = join(frameDir, `${String(frames.length).padStart(6, "0")}.jpg`);
    writeFileSync(file, Buffer.from(f.data, "base64"));
    frames.push({ file, time: f.metadata.timestamp ?? Date.now() / 1000 });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: VIEWPORT.width * SCALE,
    maxHeight: VIEWPORT.height * SCALE,
  });
  // Nudge a repaint so the first frame arrives.
  await page.mouse.move(640, 360);
  await sleep(800);

  const start = Date.now() / 1000;
  const timeline: { id: string; start: number; duration: number }[] = [];
  const ctx: Ctx = { page, links: {} };
  for (const scene of EXPLAINER_SCENES) {
    const run = SCENES[scene.id];
    if (!run) throw new Error(`No scene steps for "${scene.id}" in scripts/explainer/record.ts`);
    const t0 = Date.now() / 1000;
    timeline.push({ id: scene.id, start: t0 - start, duration: voice[scene.id] });
    console.log(`Scene ${scene.id} at ${(t0 - start).toFixed(1)}s`);
    await run(ctx);
    const left = t0 * 1000 + voice[scene.id] * 1000 + GAP_MS - Date.now();
    if (left > 0) await sleep(left);
    else if (left < -1500) console.warn(`  Scene "${scene.id}" ran ${(-left / 1000).toFixed(1)}s past its voice.`);
  }
  await sleep(1500);
  const end = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  await browser.close();
  // Leave out frames painted while a placeholder was up (and just before it was noticed).
  const waiting = (t: number) => {
    const next = loading.findIndex((l) => l.at > t);
    const now = next === -1 ? loading.at(-1) : loading[next - 1];
    return Boolean(now?.on) || (next !== -1 && loading[next].on && loading[next].at - t < 0.05);
  };
  return { frames: frames.filter((f) => !waiting(f.time)), start, end, timeline };
}

function encode({ frames, start, end, timeline }: Awaited<ReturnType<typeof record>>) {
  const videoDir = join(OUT, "explainer");
  mkdirSync(videoDir, { recursive: true });

  // Each frame shows until the next one; the last frame runs to the end.
  const usable = frames.filter((f, i) => f.time >= start || frames[i + 1]?.time > start);
  if (usable.length === 0) throw new Error("No frames were captured.");
  const lines = ["ffconcat version 1.0"];
  usable.forEach((f, i) => {
    const from = Math.max(f.time, start);
    const to = Math.min(usable[i + 1]?.time ?? end, end);
    lines.push(`file '${f.file}'`, `duration ${Math.max(to - from, 0.001).toFixed(4)}`);
  });
  lines.push(`file '${usable.at(-1)!.file}'`);
  const list = join(WORK, "frames.txt");
  writeFileSync(list, lines.join("\n"));

  // Each scene's voice starts with its scene. The music sits well under the
  // voice (about 20 dB, WCAG 1.4.7) and dips further while someone speaks.
  const duration = end - start;
  const music = join(WORK, "music.wav");
  execFileSync(PYTHON, ["-I", join(ROOT, "scripts/explainer/music.py"), duration.toFixed(3), music], { stdio: "inherit" });
  const voiceInputs = timeline.flatMap((t) => ["-i", join(WORK, `${t.id}.wav`)]);
  const musicInput = timeline.length + 1;
  const delays = timeline
    .map((t, i) => `[${i + 1}:a]adelay=${Math.round(t.start * 1000)}:all=1[a${i}]`)
    .join(";");
  const mix = [
    `${delays};${timeline.map((_, i) => `[a${i}]`).join("")}amix=inputs=${timeline.length}:normalize=0,` +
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
      "-f", "concat", "-safe", "0", "-i", list,
      ...voiceInputs,
      "-i", music,
      "-filter_complex", mix,
      "-map", "0:v", "-map", "[aout]",
      "-vf", "fps=30,format=yuv420p",
      "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-tune", "stillimage",
      "-c:a", "aac", "-b:a", "128k", "-ar", "48000",
      "-t", duration.toFixed(3),
      "-movflags", "+faststart",
      mp4,
    ],
    { stdio: "inherit" },
  );

  // The poster is the title card.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1", "-i", mp4, "-frames:v", "1", "-q:v", "3", join(OUT, EXPLAINER_FILES.poster)], {
    stdio: "inherit",
  });

  const cues = buildCues(
    timeline.map((t) => ({
      text: EXPLAINER_SCENES.find((s) => s.id === t.id)!.narration,
      start: t.start,
      duration: t.duration,
    })),
  );
  writeFileSync(join(OUT, EXPLAINER_FILES.captions), toWebVtt(cues));
  console.log(`Done: ${(end - start).toFixed(1)}s video in public/explainer/.`);
}

async function main() {
  mkdirSync(WORK, { recursive: true });
  const res = await fetch(BASE_URL).catch(() => null);
  if (!res?.ok) throw new Error(`Start a demo build (DEMO_MODE=on) at ${BASE_URL} first.`);
  const voice = await makeVoice();
  encode(await record(voice));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
