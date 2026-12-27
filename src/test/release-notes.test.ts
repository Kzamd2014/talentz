import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { releaseNotes } from "../../scripts/release-notes.mjs";

const changelog = [
  "# Changelog",
  "",
  "## Unreleased",
  "- Not out yet",
  "",
  "## 2.0.0 (2026-12-12)",
  "Version 2.",
  "",
  "### Added",
  "- Change projects",
  "",
  "## 1.0.0",
  "- First release",
  "",
].join("\n");

describe("release notes from the changelog", () => {
  it("takes the section for the tag, without its heading, up to the next version", () => {
    expect(releaseNotes(changelog, "v2.0.0")).toBe("Version 2.\n\n### Added\n- Change projects");
  });

  it("reads the last section to the end of the file", () => {
    expect(releaseNotes(changelog, "v1.0.0")).toBe("- First release");
  });

  it("returns nothing when the version has no section", () => {
    expect(releaseNotes(changelog, "v3.0.0")).toBe("");
    expect(releaseNotes(changelog, "v2.0")).toBe("");
  });

  it("finds the released 2.0.0 section in the real changelog", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    expect(releaseNotes(real, "v2.0.0")).toContain("lean change management toolkit");
  });

  it("finds the released 3.0.0 section in the real changelog", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    expect(releaseNotes(real, "v3.0.0")).toContain("Release 3: development plans");
  });

  it("finds the 3.1.0 section in the real changelog", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    const notes = releaseNotes(real, "v3.1.0");
    expect(notes).toContain("A guided tour video");
    expect(notes).not.toContain("Release 3: development plans");
  });

  it("finds the released 4.0.0 section in the real changelog", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    const notes = releaseNotes(real, "v4.0.0");
    expect(notes).toContain("Release 4: talent reviews");
    expect(notes).not.toContain("A guided tour video");
  });

  it("finds the released 5.0.0 section in the real changelog", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    const notes = releaseNotes(real, "v5.0.0");
    expect(notes).toContain("Release 5: impact, fairness and reaching everyone");
    expect(notes).not.toContain("Release 4: talent reviews");
  });

  it("finds the released 6.0.0 section in the real changelog", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    const notes = releaseNotes(real, "v6.0.0");
    expect(notes).toContain("Release 6: fits the tools you already use");
    expect(notes).not.toContain("Release 5: impact, fairness and reaching everyone");
  });

  it("finds the 7.0.0 section, matching the package version", () => {
    const real = readFileSync("docs/changelog.md", "utf8");
    const { version } = JSON.parse(readFileSync("package.json", "utf8"));
    expect(version).toBe("7.0.0");
    const notes = releaseNotes(real, `v${version}`);
    expect(notes).toContain("Release 7: the whole job in one place");
    expect(notes).not.toContain("Release 6: fits the tools you already use");
  });
});
