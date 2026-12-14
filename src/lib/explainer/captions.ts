/**
 * Closed captions (WebVTT) for the explainer video, timed to the voice.
 * Used by `npm run video`; kept here so it is tested with the app.
 */

/** One scene's narration and when its voice plays, in seconds from the start. */
export type TimedLine = { text: string; start: number; duration: number };
export type Cue = { start: number; end: number; text: string };

/** Caption lines stay short enough to read: at most 2 lines of this many characters. */
export const MAX_LINE = 42;

/** Split narration into caption-sized pieces: sentences, then clauses, then words. */
export function splitCaption(text: string, maxLine = MAX_LINE): string[] {
  const max = maxLine * 2;
  const sentences = text.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const pieces: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= max) {
      pieces.push(sentence);
      continue;
    }
    // Break long sentences after commas or colons, then pack words.
    let current = "";
    for (const word of sentence.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > max && current) {
        pieces.push(current);
        current = word;
      } else {
        current = next;
        if (/[,:;]$/.test(word) && current.length > max * 0.5) {
          pieces.push(current);
          current = "";
        }
      }
    }
    if (current) pieces.push(current);
  }
  return pieces;
}

/** Wrap a caption into at most two balanced lines. */
export function wrapCaption(text: string, maxLine = MAX_LINE): string {
  if (text.length <= maxLine) return text;
  const words = text.split(" ");
  let best = text;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const score = Math.max(a.length, b.length);
    if (score < bestScore) {
      bestScore = score;
      best = `${a}\n${b}`;
    }
  }
  return best;
}

/** Cues for each scene: its pieces share the voice's time by length. */
export function buildCues(lines: TimedLine[], maxLine = MAX_LINE): Cue[] {
  const cues: Cue[] = [];
  for (const line of lines) {
    const pieces = splitCaption(line.text, maxLine);
    const total = pieces.reduce((n, p) => n + p.length, 0);
    let t = line.start;
    for (const piece of pieces) {
      const length = (line.duration * piece.length) / total;
      cues.push({ start: t, end: t + length, text: wrapCaption(piece, maxLine) });
      t += length;
    }
  }
  return cues;
}

function timestamp(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

/** A WebVTT file for the cues. */
export function toWebVtt(cues: Cue[]): string {
  const body = cues.map((c, i) => `${i + 1}\n${timestamp(c.start)} --> ${timestamp(c.end)}\n${c.text}`).join("\n\n");
  return `WEBVTT\n\n${body}\n`;
}
