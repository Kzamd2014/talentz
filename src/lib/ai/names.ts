/**
 * Hides names and contact details in text the practitioner wrote, in a way
 * that can be undone: each becomes a numbered token before the text goes to
 * the AI, and the tokens in its answer are turned back afterwards. For survey
 * comments use redact(), which can't be undone.
 */
const ROLE_WORDS = new Set([
  "the", "and", "for", "of", "in", "at", "to", "head", "director", "manager", "lead", "leader", "chief", "officer", "senior", "junior", "team", "teams", "group", "vice",
  "president", "sales", "finance", "operations", "service", "desk", "shift", "supervisor", "supervisors", "sponsor", "project", "change", "people",
]);

/** Letters that don't come apart into a plain letter and an accent. */
const PLAIN: Record<string, string> = { ø: "o", ł: "l", đ: "d", ð: "d", ß: "ss", æ: "ae", œ: "oe", þ: "th", ı: "i" };
const APOSTROPHE = "'’‘ʼ´`";
const WORD = new RegExp(`[\\p{L}\\p{M}]+(?:[${APOSTROPHE}][\\p{L}\\p{M}]+)*`, "gu");
/** What may stand between the words of a full name. */
const BETWEEN = /^[\s.,_\-‐‑‒–]*$/;
/** Scripts written without spaces or capitals, where a name is looked for anywhere in the text. */
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;

/** A word as it is compared: no accents, apostrophes or capitals. */
const key = (word: string) =>
  word
    .toLowerCase()
    .normalize("NFD")
    .replace(new RegExp(`[\\u0300-\\u036f${APOSTROPHE}]`, "g"), "")
    .replace(/[øłđðßæœþı]/g, (c) => PLAIN[c]);
const wordsOf = (text: string): string[] => text.match(WORD) ?? [];
const partsOf = (word: string) => word.split(new RegExp(`[${APOSTROPHE}]`));

/**
 * Every word of these names as key() compares it, whole and in pieces, except
 * role words. For spotting a name typed in any case, with or without accents,
 * apostrophes and hyphens. Check a word with isNameWord.
 */
export function nameWords(names: string[]): Set<string> {
  const out = new Set<string>();
  for (const name of new Set(names)) {
    for (const joined of name.normalize("NFC").match(/[\p{L}\p{M}]+(?:[-‐‑‒–'’‘ʼ´`][\p{L}\p{M}]+)*/gu) ?? []) {
      for (const w of [joined.replace(/[-‐‑‒–]/g, ""), ...joined.split(/[-‐‑‒–]/), ...joined.split(/[-‐‑‒–'’‘ʼ´`]/)]) {
        if (w.length >= 2 && !ROLE_WORDS.has(w.toLowerCase())) out.add(key(w));
      }
    }
  }
  return out;
}

export function isNameWord(word: string, names: Set<string>): boolean {
  const bare = word.replace(/['’‘ʼ´`]s$/i, "");
  return [bare, bare.replace(/[-‐‑‒–]/g, ""), ...bare.split(/[-‐‑‒–]/), ...bare.split(/[-‐‑‒–'’‘ʼ´`]/)].some((w) => w.length >= 2 && names.has(key(w)));
}

type Known = { full: Set<string>; longest: number; words: Set<string>; anywhere: string[] };

/** Looked up word by word, never as one big pattern: that takes many seconds with thousands of names. */
function readNames(knownNames: string[]): Known {
  const known: Known = { full: new Set(), longest: 0, words: new Set(), anywhere: [] };
  const isRole = (w: string) => ROLE_WORDS.has(w.toLowerCase());
  for (const raw of new Set(knownNames)) {
    const name = raw.normalize("NFC").trim();
    if (UNSPACED.test(name)) known.anywhere.push(name, name.replace(/\s+/g, ""), ...name.split(/\s+/));
    const words = wordsOf(name);
    if (words.length > 1 && !words.every(isRole)) {
      known.full.add(words.map(key).join(" "));
      known.longest = Math.max(known.longest, words.length);
    }
    // Two capitals are usually "HR" or "IT", unless the whole name is in capitals ("BO LI").
    const shouted = words.length > 1 && name === name.toUpperCase() && !words.some(isRole);
    for (const w of words) {
      if (isRole(w) || w.length < 2 || (/^\p{Lu}{2}$/u.test(w) && !shouted)) continue;
      known.words.add(key(w));
      for (const part of partsOf(w)) if (part.length >= 3) known.words.add(key(part));
    }
    // "Anne-Marie" typed as "Annemarie".
    for (const joined of name.match(/[\p{L}\p{M}]+(?:[-‐‑‒–][\p{L}\p{M}]+)+/gu) ?? []) known.words.add(key(joined.replace(/[-‐‑‒–]/g, "")));
  }
  known.anywhere = [...new Set(known.anywhere)].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
  return known;
}

export type Hidden = { text: string; restore: (answer: string) => string };

export function hideNames(input: string, knownNames: string[]): Hidden {
  const text = input.normalize("NFC");
  const known = readNames(knownNames);

  // Which stretches to hide. Links first, since one can hold an email address.
  const taken = new Uint8Array(text.length);
  const spans: [start: number, end: number][] = [];
  const take = (start: number, end: number) => {
    if (taken.subarray(start, end).some(Boolean)) return;
    taken.fill(1, start, end);
    spans.push([start, end]);
  };
  for (const pattern of [
    /\bhttps?:\/\/\S+|\bwww\.\S+/gi,
    /[\p{L}\p{M}\p{N}_.+-]+@[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)+/gu,
    /(?<![\w])\+?\d[\d\s().-]{6,}\d/g,
  ]) {
    for (const m of text.matchAll(pattern)) take(m.index, m.index + m[0].length);
  }
  for (const name of known.anywhere) {
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) take(at, at + name.length);
  }

  const words = [...text.matchAll(WORD)].map((m) => {
    // "Lee's" is Lee.
    const word = m[0].replace(new RegExp(`[${APOSTROPHE}]s$`, "i"), "");
    return { word, key: key(word), start: m.index, end: m.index + word.length };
  });
  // Full names in any case. The longest that fits wins.
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(known.longest, words.length - i); n > 1; n--) {
      const run = words.slice(i, i + n);
      if (!known.full.has(run.map((w) => w.key).join(" "))) continue;
      if (!run.every((w, j) => j === 0 || BETWEEN.test(text.slice(run[j - 1].end, w.start)))) continue;
      take(run[0].start, run[n - 1].end);
      i += n - 1;
      break;
    }
  }
  // Then each word of a name, only as a name is written ("Mark" or "MARK", so "mark the date" stays).
  const asName = (w: string) => !/^\p{Ll}/u.test(w);
  for (const w of words) {
    if (asName(w.word) && known.words.has(w.key)) {
      take(w.start, w.end);
      continue;
    }
    let at = w.start;
    for (const part of partsOf(w.word)) {
      if (part.length >= 3 && part !== w.word && asName(part) && known.words.has(key(part))) take(at, at + part.length);
      at += part.length + 1;
    }
  }

  // Numbered tokens, passing over any the draft already has in it.
  const already = new Set(text.match(/PERSON_\d+/g) ?? []);
  const tokens = new Map<string, string>();
  const values = new Map<string, string>();
  let next = 1;
  let out = "";
  let from = 0;
  for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
    const value = text.slice(start, end);
    let token = tokens.get(value);
    if (!token) {
      while (already.has(`PERSON_${next}`)) next++;
      token = `PERSON_${next++}`;
      tokens.set(value, token);
      values.set(token, value);
    }
    out += text.slice(from, start) + token;
    from = end;
  }
  out += text.slice(from);
  return { text: out, restore: (answer) => answer.replace(/PERSON_\d+/g, (t) => values.get(t) ?? (already.has(t) ? t : "[name]")) };
}
