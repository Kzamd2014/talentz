import type { Move, Scene, Shot } from "./scenes";

/**
 * Runs in the browser. Lays real app pages (same-origin frames) on a stage and
 * draws any moment of a scene on request: `stage.draw(t)`. Nothing here uses
 * the clock, so every frame is exact however slow the computer is.
 *
 * Self-contained: record.ts sends this function to the page as text.
 */
export function installStage({ scene, phrase, length, mark }: { scene: Scene; phrase?: string; length: number; mark: string }) {
  const W = 1280;
  const H = 720;
  const WIDE = 1590; // The opening view of a scene: the whole window, smaller, with the phrase above.
  const MOVE = 1.1; // Seconds a camera move takes.
  const PHRASE_OUT = 1.45;

  const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
  const out = (p: number) => 1 - (1 - p) ** 3;
  const span = (t: number, at: number, len: number) => clamp((t - at) / len);

  const stage = document.createElement("div");
  stage.id = "stage";
  stage.style.cssText = `position:fixed;inset:0;z-index:2147483000;overflow:hidden;background:#fdeee6;font-family:var(--font-sans)`;
  const glow = document.createElement("div");
  glow.style.cssText = "position:absolute;inset:-20%;background:radial-gradient(closest-side at 25% 30%,#dccbfb,transparent),radial-gradient(closest-side at 78% 72%,#fbd0ad,transparent)";
  stage.append(glow);
  document.body.append(stage);

  // ----- Frames -------------------------------------------------------------
  type Point = { at: number; cx: number; cy: number; w: number };
  type Act = { move: Move; els: HTMLElement[]; done?: boolean; from?: { x: number; y: number }[]; text?: string };
  type View = { shot: Shot; box: HTMLElement; frame: HTMLIFrameElement; path: Point[]; acts: Act[]; max: number };

  const find = (doc: Document, el: string) => {
    const [css, text] = el.split("|");
    return [...doc.querySelectorAll<HTMLElement>(css)].filter(
      (e) => e.checkVisibility() && (!text || (e.textContent ?? "").trim().startsWith(text)),
    );
  };
  const need = (doc: Document, el: string) => {
    const found = find(doc, el);
    if (!found.length) throw new Error(`Nothing matches "${el}" on ${doc.location.pathname}`);
    return found;
  };

  const views: View[] = (scene.shots ?? []).map((shot) => {
    const box = document.createElement("div");
    box.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;overflow:hidden;background:#fff3ee;opacity:0`;
    const frame = document.createElement("iframe");
    frame.style.cssText = `border:0;width:${W}px;height:${H}px;display:block`;
    frame.dataset.page = shot.page;
    box.append(frame);
    stage.append(box);
    return { shot, box, frame, path: [], acts: [], max: 0 };
  });

  /** After the frames have loaded: work out where the camera goes and get the moves ready. */
  function ready() {
    for (const v of views) {
      const doc = v.frame.contentDocument!;
      const style = doc.createElement("style");
      style.textContent = "*{transition:none!important;animation:none!important;caret-color:transparent!important;scroll-behavior:auto!important}::-webkit-scrollbar{display:none}";
      doc.head.append(style);
      v.max = doc.documentElement.scrollHeight - H;
      v.path = v.shot.camera.map((c) => {
        if (!c.el) return { at: c.at, cx: W / 2, cy: H / 2, w: WIDE };
        const r = need(doc, c.el)[0].getBoundingClientRect();
        const w = c.width ?? W;
        return { at: c.at, cx: r.x + r.width / 2 + (c.dx ?? 0), cy: r.y + v.frame.contentWindow!.scrollY + r.height / 2 + (c.dy ?? 0), w };
      });
      v.acts = (v.shot.moves ?? []).map((move) => {
        const act: Act = { move, els: need(doc, move.el) };
        if (move.do === "people") preparePeople(doc, act);
        if (move.do === "dial") act.text = numberIn(act.els[0]).textContent!;
        return act;
      });
    }
  }

  const numberIn = (el: HTMLElement) => [...el.querySelectorAll("span")].find((s) => /^\d+\.\d+$/.test(s.textContent ?? ""))!;

  /** Where each name was: read from the page's own "Moved up (was 5. Steady core)". */
  function preparePeople(doc: Document, act: Act) {
    const LINE = 24; // A name's height in a box, with its gap.
    const boxes = [...doc.querySelectorAll<HTMLElement>('[data-testid^="box-"]')];
    // Room in every box for everyone who was ever in it.
    for (const box of boxes) box.style.minHeight = "184px";
    const names = boxes.flatMap((box) => [...box.querySelectorAll<HTMLElement>("li")]);
    const nameOf = (li: HTMLElement) => li.textContent!.split(" · ")[0].trim();
    const was = new Map<string, string>();
    for (const row of act.els[0].querySelectorAll("tbody tr")) {
      const box = row.textContent!.match(/was (\d)\./)?.[1];
      if (box) was.set(row.querySelector("th, td")!.textContent!.trim(), box);
    }
    const firstLine = (box: HTMLElement) => [...box.querySelectorAll("p")].at(-1)!.getBoundingClientRect().bottom + 8;
    const lineOf = (li: HTMLElement, box: HTMLElement) => Math.round((li.getBoundingClientRect().y - firstLine(box)) / LINE);
    // Lines already used last time, by the people who haven't moved.
    const used = new Map<string, Set<number>>(
      boxes.map((box) => [
        box.dataset.testid!,
        new Set([...box.querySelectorAll<HTMLElement>("li")].filter((li) => !was.has(nameOf(li))).map((li) => lineOf(li, box))),
      ]),
    );
    act.els = names.filter((li) => was.has(nameOf(li)));
    act.from = act.els.map((el) => {
      const id = `box-${was.get(nameOf(el))}`;
      const old = boxes.find((box) => box.dataset.testid === id)!;
      const taken = used.get(id)!;
      let line = 0;
      while (taken.has(line)) line++;
      taken.add(line);
      const now = el.getBoundingClientRect();
      return { x: old.getBoundingClientRect().x + 13 - now.x, y: firstLine(old) + line * LINE - now.y };
    });
    for (const el of act.els) el.style.cssText += ";position:relative;z-index:5;width:max-content;border-radius:6px;padding:0 6px;margin-left:-6px";
  }

  function act({ move, els, from, text }: Act, a: Act, t: number) {
    const len = move.for ?? 0.8;
    const targets = move.do === "click" || move.do === "ring" ? els.slice(0, 1) : els;
    targets.forEach((el, i) => {
      const p = span(t, move.at + i * (move.each ?? 0), len);
      if (move.do === "dial") {
        const arc = el.querySelector<SVGCircleElement>("circle[stroke-dasharray]")!;
        const full = Number.parseFloat(arc.getAttribute("stroke-dasharray")!);
        const end = Number.parseFloat(arc.getAttribute("stroke-dashoffset")!);
        const e = out(p);
        arc.style.strokeDashoffset = String(full - (full - end) * e);
        numberIn(el).textContent = (Number(text) * e).toFixed(2);
      } else if (move.do === "draw") {
        el.style.clipPath = p >= 1 ? "none" : `inset(-12px ${(1 - ease(p)) * 100}% -12px -12px)`;
      } else if (move.do === "grow") {
        el.style.transformOrigin = "0 50%";
        el.style.transform = `scaleX(${out(p)})`;
      } else if (move.do === "rise") {
        el.style.opacity = String(out(p));
        el.style.transform = p >= 1 ? "none" : `translateY(${(1 - out(p)) * 18}px)`;
      } else if (move.do === "ring") {
        const on = out(span(t, move.at, 0.4)) * (1 - span(t, move.at + len, 0.4));
        el.style.outline = `3px solid rgb(217 104 30 / ${on})`;
        el.style.outlineOffset = `${6 - 3 * on}px`;
        el.style.borderRadius = "12px";
      } else if (move.do === "people") {
        const e = ease(span(t, move.at + i * 0.1, len - 0.1 * els.length));
        const d = from![i];
        el.style.transform = `translate(${d.x * (1 - e)}px,${d.y * (1 - e)}px)`;
        const lit = clamp(Math.sin(Math.PI * e) * 1.5) + (e > 0.99 ? 1 : 0);
        el.style.background = `rgb(230 218 253 / ${clamp(lit)})`;
      } else if (move.do === "click" && t >= move.at && !a.done) {
        a.done = true;
        (el.querySelector("input") ?? el).click();
      }
    });
  }

  function aim(v: View, t: number) {
    const path = v.path;
    let now = path[0];
    for (let i = 1; i < path.length; i++) {
      const p = ease(span(t, path[i].at, MOVE));
      if (p <= 0) break;
      const mix = (a: number, b: number) => a + (b - a) * p;
      now = { at: 0, cx: mix(now.cx, path[i].cx), cy: mix(now.cy, path[i].cy), w: Math.exp(mix(Math.log(now.w), Math.log(path[i].w))) };
    }
    // A slow push in, so no shot ever stands still.
    const s = (W / now.w) * (1 + 0.005 * (t - v.shot.at));
    const scroll = Math.round(clamp(now.cy - H / 2, 0, Math.max(0, v.max)));
    v.frame.contentWindow!.scrollTo(0, scroll);
    let x = W / 2 - now.cx * s;
    let y = H / 2 - (now.cy - scroll) * s;
    if (s >= 1) {
      x = clamp(x, W - W * s, 0);
      y = clamp(y, H - H * s, 0);
    } else {
      x = (W - W * s) / 2;
      y = (H - H * s) / 2 + 52 * clamp((1 - s) / 0.19);
    }
    const round = s < 1 ? 16 / s : 16 * clamp(1.15 - s, 0, 0.15) * 6;
    v.box.style.borderRadius = `${round}px`;
    v.box.style.boxShadow = "0 30px 70px rgb(60 30 110 / .28)";
    return { x, y, s };
  }

  // ----- Words --------------------------------------------------------------
  const words = document.createElement("p");
  if (phrase) {
    words.innerHTML = `<span style="display:inline-block;width:52px;height:5px;border-radius:3px;background:#d9681e;margin-right:18px;vertical-align:middle"></span>`;
    words.append(phrase);
    words.style.cssText = "position:absolute;left:0;right:0;top:32px;margin:0;text-align:center;font-family:var(--font-serif);font-weight:600;font-size:46px;line-height:1.15;color:#1E1633;letter-spacing:-.01em";
    stage.append(words);
  }

  const card = document.createElement("div");
  if (scene.card) {
    card.style.cssText = "position:absolute;inset:0;background:#1E1633;color:#fff;display:flex;flex-direction:column;justify-content:center;gap:28px;padding:0 120px";
    const parts = [
      `<div style="display:flex;align-items:center;gap:18px">${mark}<span style="font-family:var(--font-serif);font-size:56px;font-weight:600;letter-spacing:-.01em">Talentz</span></div>`,
      `<p style="font-family:var(--font-serif);font-size:44px;line-height:1.15;max-width:900px;margin:0">${scene.card.headline}</p>`,
      `<p style="font-size:24px;color:#ddd3ef;margin:0;display:flex;align-items:center;gap:14px"><span style="width:44px;height:4px;border-radius:2px;background:#f08a3e"></span>${scene.card.line}</p>`,
    ];
    card.innerHTML = parts.map((p) => `<div>${p}</div>`).join("");
    stage.append(card);
  }

  // ----- One moment ---------------------------------------------------------
  function draw(t: number) {
    glow.style.transform = `translate(${Math.sin(t / 5) * 40}px,${Math.cos(t / 6) * 24}px)`;
    const leave = span(t, length - 0.35, 0.35);
    views.forEach((v, i) => {
      const first = i === 0;
      const next = views[i + 1];
      const on = t >= v.shot.at && (!next || t < next.shot.at + 0.4);
      v.box.style.visibility = on ? "visible" : "hidden";
      if (!on) return;
      for (const a of v.acts) act(a, a, t);
      const enter = out(span(t, v.shot.at, first ? 0.55 : 0.4));
      const { x, y, s } = aim(v, t);
      const slide = first ? (1 - enter) * 90 : 0;
      v.box.style.opacity = String(enter * (1 - leave));
      v.box.style.transform = `translate(${x + slide - leave * 60}px,${y}px) scale(${s})`;
    });
    if (phrase) {
      const enter = out(span(t, 0.1, 0.45));
      const gone = span(t, PHRASE_OUT, 0.45);
      words.style.opacity = String(enter * (1 - gone));
      words.style.transform = `translateY(${(1 - enter) * 22 - gone * 24}px)`;
    }
    if (scene.card) {
      card.style.opacity = String(out(span(t, 0, 0.5)) * (scene.mood === "close" ? 1 : 1 - leave));
      [...card.children].forEach((el, i) => {
        const p = out(span(t, 0.2 + i * 0.25, 0.7));
        (el as HTMLElement).style.opacity = String(p);
        (el as HTMLElement).style.transform = `translateY(${(1 - p) * 26}px)`;
      });
    }
  }

  (window as unknown as { stage: unknown }).stage = { ready, draw };
}
