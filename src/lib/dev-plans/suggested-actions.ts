/**
 * Suggested development actions, offered when no AI provider is set up (or
 * when it fails). Original wording written for Talentz, CC BY 4.0 like the
 * bundled templates. Keyed by the competency names in the bundled leadership
 * set (src/templates/leadership.ts); any other competency gets the general
 * list with its name filled in.
 */
import type { ActionKind } from "./validate";

export type SuggestedAction = { text: string; kind: ActionKind };

export const SUGGESTED_ACTIONS: Record<string, SuggestedAction[]> = {
  "Setting direction": [
    { kind: "on_the_job", text: "Write a one-page outline of where the team is heading this year, and talk it through with the team" },
    { kind: "on_the_job", text: "For your next three decisions, set a date to decide by and tell people what it is" },
    { kind: "with_others", text: "Ask two people on the team what they see as the team's top priorities, and compare their answers with yours" },
    { kind: "with_others", text: "Spend an hour with a leader who sets direction well, and ask how they choose what comes first" },
    { kind: "learning", text: "Read or watch one short piece on making decisions without all the facts, and note one thing to try" },
  ],
  "Building trust": [
    { kind: "on_the_job", text: "Keep a list of what you promise in meetings, and close each item or say early when it will be late" },
    { kind: "on_the_job", text: "When a decision affects the team, explain the reasons, including what you weighed against it" },
    { kind: "with_others", text: "Ask a colleague you trust how consistent you are, and act on one thing they say" },
    { kind: "with_others", text: "Ask each person on the team what helps them trust a manager" },
    { kind: "learning", text: "Learn one way to own a mistake openly, and use it the next time something goes wrong" },
  ],
  "Communicating and listening": [
    { kind: "on_the_job", text: "Start each team meeting with time for the team's questions, before your own updates" },
    { kind: "on_the_job", text: "In one-to-ones, sum up what you heard before you give your view" },
    { kind: "with_others", text: "Ask a colleague to sit in on a meeting you run and tell you how much you talked compared with others" },
    { kind: "with_others", text: "Practise explaining a change in plain words with someone from another team" },
    { kind: "learning", text: "Take a short course on listening well, and try one technique each week" },
  ],
  "Developing people": [
    { kind: "on_the_job", text: "Hold a monthly one-to-one with each person that includes one question about their growth" },
    { kind: "on_the_job", text: "Hand one piece of your own work to someone on the team as a stretch task, with support" },
    { kind: "with_others", text: "Find a mentor known for growing people, and meet them three times over the next few months" },
    { kind: "with_others", text: "Ask each person on the team what kind of recognition matters to them" },
    { kind: "learning", text: "Learn a simple coaching approach and use it in two conversations this month" },
  ],
  "Delivering results": [
    { kind: "on_the_job", text: "Agree a clear goal and a finish line for each person's main piece of work" },
    { kind: "on_the_job", text: "Check progress with the team each week and clear one thing that is in their way" },
    { kind: "with_others", text: "Ask a peer to look at how you plan work and where things tend to slip" },
    { kind: "with_others", text: "Shadow a leader known for getting things done during a busy period" },
    { kind: "learning", text: "Learn one simple planning method and use it on your next project" },
  ],
  "Leading change": [
    { kind: "on_the_job", text: "Before the next change, write down who it affects and what each group is likely to worry about" },
    { kind: "on_the_job", text: "Hold an open session where the team can raise concerns about a change, and answer each one" },
    { kind: "with_others", text: "Talk with a colleague who has led a change well, and ask what they would do differently" },
    { kind: "with_others", text: "Ask two people who doubt a change what would help them, and act on one idea" },
    { kind: "learning", text: "Read about how people react to change, and plan one step for each stage" },
  ],
};

/** For a competency not on the list: general actions with its name in them. */
export function generalActions(competency: string): SuggestedAction[] {
  const c = `“${competency}”`;
  return [
    { kind: "on_the_job", text: `Take the lead on one piece of your current work that calls for ${c}` },
    { kind: "with_others", text: `Ask someone who is strong in ${c} how they go about it, and try one of their habits` },
    { kind: "with_others", text: `After a piece of work, ask two colleagues for feedback on your ${c}` },
    { kind: "learning", text: `Find a short course, book or talk on ${c}, and note one thing to try at work` },
    { kind: "on_the_job", text: `Once a month, look back at how your ${c} went and choose one thing to try next` },
  ];
}

/** The bundled suggestions for a competency (case and spacing don't matter). */
export function bundledSuggestions(competency: string): SuggestedAction[] {
  const key = competency.trim().replace(/\s+/g, " ").toLowerCase();
  const match = Object.keys(SUGGESTED_ACTIONS).find((k) => k.toLowerCase() === key);
  return match ? SUGGESTED_ACTIONS[match] : generalActions(competency.trim());
}
