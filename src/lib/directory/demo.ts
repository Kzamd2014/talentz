/**
 * The demo site's made-up staff directory (Release 6). It holds the demo's
 * sample people plus a few differences to review: two new starters, a team
 * move, a changed name and email, and someone who has left. Nothing here
 * calls Microsoft or Google, and no one in it is real.
 */
import { samplePlan, samplePrivatePlan, sampleTalentPeople } from "@/db/sample-data";
import { isDemo } from "@/lib/demo";
import { DIRECTORY_LABELS, type DirectoryProvider } from "./providers";
import type { DirectoryEntry, DirectoryRead } from "./read";

/** Stands where a provider's id for the organization would be. No real tenant can have it. */
export const DEMO_DIRECTORY = "demo:made-up";

/** What to call the connected directory. The demo's is never called Microsoft's or Google's. */
export const directoryName = (provider: DirectoryProvider) => (isDemo() ? "the made-up staff directory" : DIRECTORY_LABELS[provider]);

const SAMPLE = [
  { ...samplePlan.person, team: "Operations" },
  { ...samplePrivatePlan.person, team: "Operations" },
  ...sampleTalentPeople,
];

const idOf = (email: string) => `demo-${email.split("@")[0]}`;

/** The sample people by email, as if an earlier review had matched them. */
export const demoDirectoryIds = new Map(SAMPLE.map((p) => [p.email as string, idOf(p.email)]));

const entry = (email: string, name: string, department: string | null, jobTitle: string | null, managerEmail: string | null = null): DirectoryEntry => ({
  directoryId: idOf(email),
  name,
  email,
  department,
  jobTitle,
  location: null,
  managerEmail,
  unclear: !jobTitle && !managerEmail,
});

const CHANGED: Record<string, Partial<DirectoryEntry> | null> = {
  "Dana Whitfield": null, // has left
  "Hugo Martin": { department: "Operations" },
  "Grace Kim": { name: "Grace Kim-Lopez", email: "grace.kim-lopez@example.com" },
};

export function readDemoDirectory(): Extract<DirectoryRead, { ok: true }> {
  const known = SAMPLE.flatMap((p) => {
    const change = CHANGED[p.name];
    return change === null ? [] : [{ ...entry(p.email, p.name, p.team, p.jobTitle), ...change }];
  });
  return {
    ok: true,
    leftOut: { guests: 1, turnedOff: 1 },
    entries: [
      ...known,
      entry("maya.osei@example.com", "Maya Osei", "Operations", "Shift supervisor"),
      entry("tom.becker@example.com", "Tom Becker", "Sales", "Account manager"),
      entry("meeting.room.2@example.com", "Meeting Room 2", "Operations", null),
      entry("ines.costa@example.com", "Ines Costa", "Finance", "Finance manager"),
      entry("omar.haddad@example.com", "Omar Haddad", "Finance", "Payroll officer"),
      entry("ruth.adler@example.com", "Ruth Adler", "Finance", "Accountant"),
    ],
  };
}
