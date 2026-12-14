// Prints the docs/changelog.md section for one version, for the release
// workflow (.github/workflows/release.yml).
//   node scripts/release-notes.mjs v3.0.0 docs/changelog.md
// Matches a heading like "## 3.0.0" or "## 3.0.0 (2026-12-20)" and prints
// everything up to the next "## " heading, without the heading itself.
// Prints nothing (exit code 1) when there is no such section.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function releaseNotes(changelog, tag) {
  const version = tag.replace(/^v/, "");
  const lines = changelog.split(/\r?\n/);
  const isHeading = (line) => /^## /.test(line);
  const start = lines.findIndex(
    (line) => isHeading(line) && line.slice(3).trim().split(/\s+/)[0] === version,
  );
  if (start === -1) return "";
  let end = lines.findIndex((line, i) => i > start && isHeading(line));
  if (end === -1) end = lines.length;
  return lines.slice(start + 1, end).join("\n").trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [tag, file = "docs/changelog.md"] = process.argv.slice(2);
  if (!tag) {
    console.error("Usage: node scripts/release-notes.mjs <tag> [changelog]");
    process.exit(2);
  }
  const notes = releaseNotes(readFileSync(file, "utf8"), tag);
  if (!notes) process.exit(1);
  console.log(notes);
}
