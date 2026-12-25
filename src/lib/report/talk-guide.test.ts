import { describe, expect, it } from "vitest";
import type { TeamResult } from "@/lib/data/team-results";
import { OTHER } from "@/lib/themes/keywords";
import { talkGuide } from "./talk-guide";

type Ready = Extract<TeamResult, { state: "ready" }>;
const section = (name: string, mean: number | null, target: number | null = null) => ({ name, mean, target, gap: mean === null || target === null ? null : target - mean });
const team = (over: Partial<Ready>): Ready => ({ teamId: "t", name: "Wards", state: "ready", overall: 3.21, sections: [], themes: [], change: null, ...over });
const row = (name: string, change: number | null) => ({ name, before: 3, after: 3, change });

describe("the team talk guide", () => {
  it("picks the biggest gap to work on and the highest score to keep going", () => {
    const g = talkGuide(
      team({
        sections: [section("Clarity", 3.4, 3.5), section("Support", 3.6, 4.5), section("Growth", 4.2, 4), section("Hidden", null, 4)],
        themes: [OTHER, "Workload"],
        change: { round: 1, overall: row("Overall", 0), rows: [row("Support", -0.4), row("Growth", 0.3), row("Hidden", null)] },
      }),
      new Map([["Support", ["One", "Two", "Three", "Four"]]]),
    )!;
    expect(g.focus).toBe("Support");
    expect(g.say[1]).toBe("Of the areas I can see, the strongest is “Growth”. It is higher than in our last survey. I'd like us to keep that going.");
    expect(g.say[2]).toBe("The area I'd like us to work on is “Support”. It is lower than in our last survey. It is below where our organization wants it to be.");
    expect(g.ask[1]).toBe("Several people wrote about workload. What would help most with that?");
    expect(g.ideas).toEqual(["One", "Two", "Three"]);
  });

  it("works with no targets, one area or level scores", () => {
    expect(talkGuide(team({ sections: [section("A", 4.5), section("B", 4.1)] }), new Map())).toMatchObject({ focus: "B", ideas: [] });
    // A low score with no target is never called fine.
    expect(talkGuide(team({ sections: [section("A", 2), section("B", 4)] }), new Map())!.say[2]).toBe("The area I'd like us to work on is “A”. It has the most room to grow.");
    const one = talkGuide(team({ sections: [section("A", 4.5, 4)] }), new Map())!;
    expect(one.say[1]).toContain("one area only");
    expect(one.say[2]).toContain("where our organization wants it to be, and");
    expect(talkGuide(team({ sections: [section("A", 4), section("B", 4)] }), new Map())!.say[1]).toContain("close together");
    expect(talkGuide(team({ sections: [section("A", null)] }), new Map())).toBeNull();
  });

  it("says areas are close together only when they are", () => {
    const say = (...sections: Ready["sections"]) => talkGuide(team({ sections }), new Map())!.say;
    expect(say(section("A", 4), section("B", 3.99))[1]).toContain("close together");
    expect(say(section("A", 4), section("B", 3.99))[2]).toContain("a good place to start");
    expect(say(section("A", 4.1), section("B", 4))[1]).toContain("the strongest is “A”");
    // The furthest below its target can also be the highest score.
    expect(say(section("A", 4.2, 5), section("B", 2, 2.5))[1]).toBe("“A” is one of our stronger areas, but it is also the furthest from where our organization wants it to be.");
  });

  it("mentions a change only when it is shown and 0.1 or more", () => {
    const say = (change: number | null) =>
      talkGuide(team({ sections: [section("A", 4), section("B", 3)], change: { round: 1, overall: row("Overall", 0), rows: [row("B", change)] } }), new Map())!.say[2];
    expect(say(null)).not.toContain("last survey");
    expect(say(0.09)).not.toContain("last survey");
    expect(say(0.1)).toContain("higher than in our last survey");
  });

  it("asks a general question when only the catch-all theme was raised", () => {
    expect(talkGuide(team({ sections: [section("A", 4)], themes: [OTHER] }), new Map())!.ask[1]).toContain("one small thing");
  });

  it("never holds a score or a count", () => {
    const g = talkGuide(
      team({
        sections: [section("Clarity", 3.4, 3.5), section("Support", 3.6, 4.5)],
        themes: ["Workload"],
        change: { round: 1, overall: row("Overall", 0.2), rows: [row("Clarity", 0.4), row("Support", -0.3)] },
      }),
      new Map(),
    );
    expect(JSON.stringify(g)).not.toMatch(/\d/);
  });
});
