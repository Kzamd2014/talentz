#!/usr/bin/env node
/**
 * Keeps the "Recent changes" list in README.md current as pull requests merge.
 * Run by .github/workflows/readme.yml; no AI and no third-party services.
 *
 * Usage: node scripts/update-readme.mjs
 *   PR_NUMBER, PR_TITLE, PR_MERGED_AT (ISO date) and PR_URL come from the
 *   environment. The README is changed only between the two marker comments.
 * Exits 0 whether or not anything changed; the workflow commits only a diff.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const START = "<!-- recent-changes:start -->";
export const END = "<!-- recent-changes:end -->";
/** How many merged pull requests the README lists. */
export const KEEP = 10;

/**
 * A pull request title is written by whoever opened it: keep it to one plain
 * line with no HTML, so it can't break the README or hide anything in it.
 */
export function cleanTitle(title) {
  const plain = String(title)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 120 ? `${plain.slice(0, 117).trimEnd()}...` : plain;
}

/** One list line: date, title and a link to the pull request. */
export function entryLine({ number, title, mergedAt, url }) {
  const date = String(mergedAt).slice(0, 10);
  return `- ${date}: ${cleanTitle(title)} ([#${number}](${url}))`;
}

const prNumberOf = (line) => line.match(/\(\[#(\d+)\]\(/)?.[1];

/**
 * Returns the README with this pull request added at the top of the list,
 * replacing an older line for the same number and keeping the newest KEEP.
 * Throws when the markers are missing, so a moved section is noticed.
 */
export function addEntry(readme, pr) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`README.md needs the ${START} and ${END} markers.`);
  }
  const body = readme.slice(start + START.length, end);
  const number = String(pr.number);
  const kept = body
    .split("\n")
    .filter((line) => line.startsWith("- ") && prNumberOf(line) !== number);
  const lines = [entryLine(pr), ...kept].slice(0, KEEP);
  return `${readme.slice(0, start)}${START}\n${lines.join("\n")}\n${readme.slice(end)}`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { PR_NUMBER, PR_TITLE, PR_MERGED_AT, PR_URL } = process.env;
  if (!PR_NUMBER || !PR_TITLE || !PR_MERGED_AT || !PR_URL) {
    console.error("Set PR_NUMBER, PR_TITLE, PR_MERGED_AT and PR_URL.");
    process.exit(1);
  }
  const before = readFileSync("README.md", "utf8");
  const after = addEntry(before, {
    number: PR_NUMBER,
    title: PR_TITLE,
    mergedAt: PR_MERGED_AT,
    url: PR_URL,
  });
  if (after !== before) writeFileSync("README.md", after);
  console.log(after === before ? "README.md already up to date." : `Added #${PR_NUMBER} to README.md.`);
}
