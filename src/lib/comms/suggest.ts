/**
 * Suggested messages and training for a change, with no AI: the same inputs
 * always give the same list. Built from the dates, from what the practitioner
 * recorded under "Who is affected", and from the one area everyone together
 * scored lowest (already past the anonymity floor). It never uses one group's
 * scores, comments or anyone on the stakeholder map.
 */
import { ASPECTS, type Aspect, type ImpactInput, overallSize, sizeWord } from "@/lib/affected/validate";
import { groupKey } from "@/lib/changes/load";
import { addDays } from "@/lib/dev-plans/check-ins";
import type { Concern } from "@/lib/rehearsal/concerns";
import { type CommInput, type CommKind, EVERYONE } from "./validate";

export type SuggestInput = {
  today: string;
  startDate: string;
  goLiveDate: string | null;
  impacts: ImpactInput[];
  /** What everyone together is least sure of, or null without a readiness round to use. */
  concern: Concern | null;
};

/** Parts of someone's work that take practice, not only a message. */
const LEARNED: Aspect[] = ["tasks", "tools", "skills"];

const CONCERN_MESSAGES: Record<Concern, { title: string; body: string }> = {
  why: { title: "Your questions about why, answered", body: "What isn't working today: [add an example]\nWhat happens if nothing changes: [add]\nThe questions we hear most, with answers: [add]" },
  belief: { title: "How we know this can work", body: "Where this has already worked: [add]\nWhat we changed after trying it: [add]\nHow we will tell if it isn't working: [add]" },
  support: { title: "The help you will get", body: "Training and practice time: [add dates]\nWho to ask on the day: [add]\nWhat to do when something goes wrong: [add]" },
  leadership: { title: "What leaders are doing themselves", body: "What our leaders are changing in their own work: [add]\nWhen you can put questions to them: [add]" },
  capacity: { title: "What we are pausing to make room", body: "Work that stops or waits: [add]\nExtra cover during the change: [add]\nWho to tell when it's too much: [add]" },
};

/** The nearest weekday: Saturday goes back to Friday, Sunday on to Monday. Never before `earliest`. */
export function weekday(iso: string, earliest: string): string {
  const day = iso < earliest ? earliest : iso;
  const n = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (n === 0) return addDays(day, 1);
  if (n === 6) return addDays(day, -1) < earliest ? addDays(day, 2) : addDays(day, -1);
  return day;
}

/** The parts that change for a group, biggest first. */
const parts = (sizes: ImpactInput["sizes"]) =>
  ASPECTS.flatMap((a) => (sizes[a.key] ? [{ ...a, size: sizes[a.key]! }] : [])).sort((a, b) => b.size - a.size);

const needsTraining = (i: Pick<ImpactInput, "sizes">) => LEARNED.some((key) => (i.sizes[key] ?? 0) >= 2);

export function suggestComms({ today, startDate, goLiveDate, impacts, concern }: SuggestInput): CommInput[] {
  const earliest = startDate > today ? startDate : today;
  const live = goLiveDate !== null && goLiveDate < today;
  const at = (days: number) => (goLiveDate ? weekday(addDays(goLiveDate, days), earliest) : null);
  const list: CommInput[] = [];
  const add = (kind: CommKind, audience: string, title: string, sender: string, channel: string, onDate: string | null, body: string | null) =>
    list.push({ kind, audience, title, sender, channel, onDate, body });

  if (!live) {
    add("message", EVERYONE, "Why this change is happening", "Sponsor", "All-staff meeting", weekday(earliest, earliest),
      "What is changing: [add]\nWhy now: [add]\nWhat stays the same: [add]\nWhen: [add dates]\nWhere to ask questions: [add]");
    if (concern) add("message", EVERYONE, CONCERN_MESSAGES[concern].title, "Sponsor", "Team meeting", at(-35), CONCERN_MESSAGES[concern].body);
    for (const i of impacts) {
      const big = overallSize(i.sizes) >= 2;
      const body = [
        i.before ? `Today: ${i.before}` : null,
        i.after ? `After the change: ${i.after}` : null,
        `What changes most: ${parts(i.sizes).map((p) => `${p.label.toLowerCase()} (${sizeWord(p.size).toLowerCase()})`).join(", ")}`,
        "Where to ask questions: [add]",
      ];
      add("message", i.group, `What changes for ${i.group}`.slice(0, 160), big ? "Line manager" : "Change lead", big ? "Team meeting" : "Email", at(big ? -28 : -14), body.filter(Boolean).join("\n"));
      if (needsTraining(i)) {
        const learn = parts(i.sizes).filter((p) => LEARNED.includes(p.key) && p.size >= 2);
        const what = new Intl.ListFormat("en").format(learn.map((p) => p.label.toLowerCase()));
        add("training", i.group, `Practice before go-live: ${what}`, "Trainer", "Hands-on session", at(learn[0].size === 3 ? -21 : -14), "People can: [say what they should be able to do afterwards]");
        if (learn[0].size === 3) add("training", i.group, "Follow-up: what is still hard", "Trainer", "Hands-on session", at(14), null);
      }
    }
    add("message", EVERYONE, "What happens on the first day", "Change lead", "Email", at(-5), "What to do first: [add]\nWho can help on the day: [add]\nWhat to do if something doesn't work: [add]");
  }
  add("message", EVERYONE, "What we heard, and what we changed", "Sponsor", "All-staff meeting", at(30), "What is going well: [add]\nWhat has been hard: [add]\nWhat we changed because of it: [add]");
  return list;
}

const sameAs = (c: Pick<CommInput, "kind" | "audience" | "title">) => [c.kind, groupKey(c.audience), groupKey(c.title)].join("|");

/** Suggestions that aren't in the plan yet. */
export function notYetPlanned(suggested: CommInput[], planned: Pick<CommInput, "kind" | "audience" | "title">[]): CommInput[] {
  const have = new Set(planned.map(sameAs));
  return suggested.filter((s) => !have.has(sameAs(s)));
}

export type Uncovered = { group: string; needs: CommKind[] };

/**
 * Groups with a medium or large change and nothing planned just for them. A
 * message to everyone doesn't count: it can't say what changes for one group.
 */
export function uncovered(impacts: Pick<ImpactInput, "group" | "sizes">[], planned: Pick<CommInput, "kind" | "audience">[]): Uncovered[] {
  const has = (group: string, kind: CommKind) => planned.some((c) => c.kind === kind && groupKey(c.audience) === groupKey(group));
  return impacts.flatMap((i) => {
    const needs: CommKind[] = [];
    if (overallSize(i.sizes) >= 2 && !has(i.group, "message")) needs.push("message");
    if (needsTraining(i) && !has(i.group, "training")) needs.push("training");
    return needs.length ? [{ group: i.group, needs }] : [];
  });
}
