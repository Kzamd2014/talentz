import { describe, expect, it } from "vitest";
import { EXPLAINER_SCENES } from "@/content/explainer";
import { buildCues, MAX_LINE, splitCaption, toWebVtt, wrapCaption } from "./captions";

describe("explainer captions", () => {
  it("splits narration into sentences that fit two lines", () => {
    expect(splitCaption("One short line. And another one!")).toEqual(["One short line.", "And another one!"]);
    for (const scene of EXPLAINER_SCENES) {
      const pieces = splitCaption(scene.narration);
      expect(pieces.join(" ")).toBe(scene.narration);
      for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(MAX_LINE * 2);
    }
  });

  it("wraps a caption into two balanced lines", () => {
    const wrapped = wrapCaption("Everyone gets their own private link, and nobody needs an account.");
    const lines = wrapped.split("\n");
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(MAX_LINE);
    expect(wrapCaption("Short.")).toBe("Short.");
  });

  it("times cues inside each scene's voice, in order", () => {
    const cues = buildCues([
      { text: "First sentence here. Second, much longer sentence comes after it.", start: 1, duration: 4 },
      { text: "Next scene.", start: 6, duration: 1.5 },
    ]);
    expect(cues).toHaveLength(3);
    expect(cues[0].start).toBe(1);
    expect(cues[1].end).toBeCloseTo(5);
    expect(cues[1].end - cues[1].start).toBeGreaterThan(cues[0].end - cues[0].start);
    expect(cues[2]).toEqual({ start: 6, end: 7.5, text: "Next scene." });
  });

  it("writes WebVTT", () => {
    const vtt = toWebVtt([{ start: 61.5, end: 63.25, text: "Hello\nthere" }]);
    expect(vtt).toBe("WEBVTT\n\n1\n00:01:01.500 --> 00:01:03.250\nHello\nthere\n");
  });

  it("every scene has narration and a unique id", () => {
    const ids = EXPLAINER_SCENES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of EXPLAINER_SCENES) expect(s.narration.trim()).not.toBe("");
  });
});
