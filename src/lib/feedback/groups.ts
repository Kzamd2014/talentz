/**
 * 360 rater groups (Release 4). Stored as the invite's and response's group
 * tag, so the existing floor and subtraction rules apply to them.
 */
export const RATER_GROUPS = ["manager", "peer", "direct_report", "other"] as const;
export type RaterGroup = (typeof RATER_GROUPS)[number];

export const RATER_GROUP_LABELS: Record<RaterGroup, string> = {
  manager: "Manager",
  peer: "Peers",
  direct_report: "Direct reports",
  other: "Others",
};

const ALIASES: Record<string, RaterGroup> = {
  manager: "manager",
  managers: "manager",
  "line manager": "manager",
  boss: "manager",
  peer: "peer",
  peers: "peer",
  colleague: "peer",
  colleagues: "peer",
  "direct report": "direct_report",
  "direct reports": "direct_report",
  direct_report: "direct_report",
  report: "direct_report",
  reports: "direct_report",
  other: "other",
  others: "other",
};

/** A group typed or pasted by a practitioner ("Peers", "direct report"), or null if it isn't one of the four. */
export function readRaterGroup(raw: string | null | undefined): RaterGroup | null {
  if (!raw) return null;
  return ALIASES[raw.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;
}

export const raterGroupLabel = (group: string | null) =>
  group && group in RATER_GROUP_LABELS ? RATER_GROUP_LABELS[group as RaterGroup] : (group ?? "No group");

/** The first word of a name, for statements like "{name} listens to concerns". */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Put the person's first name into a 360 statement. */
export const personalize = (text: string, name: string) => text.replaceAll("{name}", firstName(name));

/** An email as one mailbox: lower case, without a "+tag" (kim+360@x.test is kim@x.test). */
export const mailbox = (email: string) => {
  const [local, domain] = email.trim().toLowerCase().split("@");
  return `${local.split("+")[0]}@${domain ?? ""}`;
};
