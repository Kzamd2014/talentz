/**
 * A one-page guide for a manager to talk through results with their team:
 * three things to say, three questions to ask and ideas for one action.
 * Fixed rules, no AI. Pure; built only from what getTeamResults already
 * shows the manager (section averages, themes raised by the floor or more).
 *
 * It holds no scores, counts or comments, because it gets printed, carried
 * into a room and left on tables.
 */
import type { TeamResult } from "@/lib/data/team-results";
import { STEADY } from "@/lib/impact/wording";
import { OTHER } from "@/lib/themes/keywords";

type Ready = Extract<TeamResult, { state: "ready" }>;

export type TalkGuide = {
  /** The area to talk about. */
  focus: string;
  say: [string, string, string];
  ask: [string, string, string];
  /** Ways to improve the area, from the survey's template. May be empty. */
  ideas: string[];
};

const quoted = (name: string) => `“${name}”`;

/** Null when no area has a score to talk about. */
export function talkGuide(team: Ready, suggestions: Map<string, string[]>): TalkGuide | null {
  const scored = team.sections.flatMap((s) => (s.mean === null ? [] : [{ ...s, mean: s.mean }]));
  if (scored.length === 0) return null;
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const below = scored.filter((s) => s.gap !== null && s.gap > 0).sort((a, b) => b.gap! - a.gap! || byName(a, b));
  const lowest = [...scored].sort((a, b) => a.mean - b.mean || byName(a, b))[0];
  const focus = below[0] ?? lowest;
  const best = scored.filter((s) => s.name !== focus.name).sort((a, b) => b.mean - a.mean || byName(a, b))[0];

  const means = scored.map((s) => s.mean);
  // Rounded, so 4.1 and 4.0 count as 0.1 apart.
  const close = Math.round((Math.max(...means) - Math.min(...means)) * 100) / 100 < STEADY;

  const moved = (team.change?.rows ?? []).filter((r) => r.change !== null && Math.abs(r.change) >= STEADY);
  const change = (name: string) => {
    const by = moved.find((r) => r.name === name)?.change;
    return by ? ` It is ${by > 0 ? "higher" : "lower"} than in our last survey.` : "";
  };
  // Raised by enough people to show; the catch-all theme says nothing useful.
  const theme = team.themes.find((t) => t !== OTHER);

  return {
    focus: focus.name,
    say: [
      "Thank you for answering. I see the team's average scores and the main topics people wrote about. I'm not shown who answered, anyone's own answers or the comments themselves.",
      !best
        ? "I can see a score for one area only, so that is the one I'd like us to talk about."
        : close
          ? "The areas I can see came out close together, so there is no single strong or weak spot."
          : best.mean > focus.mean
            ? `Of the areas I can see, the strongest is ${quoted(best.name)}.${change(best.name)} I'd like us to keep that going.`
            : `${quoted(focus.name)} is one of our stronger areas, but it is also the furthest from where our organization wants it to be.`,
      `The area I'd like us to work on is ${quoted(focus.name)}.${change(focus.name)} ${
        below.length
          ? "It is below where our organization wants it to be."
          : focus.gap === null
            ? close
              ? "It is a good place to start."
              : "It has the most room to grow."
            : close
              ? "It is where our organization wants it to be, and I'd like us to keep it there."
              : "It is where our organization wants it to be, but it has the most room to grow."
      }`,
    ],
    ask: [
      `Thinking about ${quoted(focus.name)}: what already works well for us, and what gets in the way?`,
      theme
        ? `Several people wrote about ${theme.toLowerCase()}. What would help most with that?`
        : `What is one small thing we could change in the next month to make ${quoted(focus.name)} better?`,
      "What can we do ourselves, and what do you need from me?",
    ],
    ideas: (suggestions.get(focus.name) ?? []).slice(0, 3),
  };
}
