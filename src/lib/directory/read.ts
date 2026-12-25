/**
 * Reading an organization's whole staff directory, one small reader per
 * provider (Release 6). Read-only. The answer is held in memory only: the
 * callers keep the chosen departments and drop the rest.
 *
 * It is all or nothing. If any page can't be read, nothing is returned, so
 * half a directory can never make people look as if they have left.
 */
import { checkGrant, type DirectorySettings, getJson, GRAPH } from "./providers";

export type DirectoryEntry = {
  /** The provider's own id for the person. Never shown. */
  directoryId: string;
  name: string;
  /** Null when the directory has no email address for them. */
  email: string | null;
  department: string | null;
  jobTitle: string | null;
  location: string | null;
  managerEmail: string | null;
  /** The directory doesn't say enough to tell a person from a shared mailbox or a room. */
  unclear: boolean;
};

/** ended: access is over and an owner must reconnect. failed: may work later. */
export type ReadProblem = "ended" | "not-admin" | "wider" | "failed";
export type DirectoryRead =
  | { ok: true; entries: DirectoryEntry[]; leftOut: { guests: number; turnedOff: number } }
  | { ok: false; reason: ReadProblem };

const ENDED = ["invalid_grant", "interaction_required", "consent_required", "login_required"];

/** Swap the lasting key for one that works for about an hour. Microsoft sends a new lasting key each time. */
export async function refreshAccess(
  settings: DirectorySettings,
  refreshToken: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; accessToken: string; refreshToken: string | null } | { ok: false; reason: ReadProblem }> {
  const { status, body } = await getJson(fetcher, settings.tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
      ...(settings.provider === "microsoft" ? { scope: settings.scope } : {}),
    }),
  });
  if (status !== 200 || typeof body?.access_token !== "string") {
    return { ok: false, reason: typeof body?.error === "string" && ENDED.includes(body.error) ? "ended" : "failed" };
  }
  const grant = checkGrant(settings, body.scope);
  if (grant !== "ok") return { ok: false, reason: grant === "wider" ? "wider" : "ended" };
  return { ok: true, accessToken: body.access_token, refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null };
}

type Raw = Record<string, unknown>;
type Parsed = { entry: DirectoryEntry; managerId?: string } | "guest" | "off" | "bad";

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "") || null;
const email = (v: unknown) => text(v)?.toLowerCase() ?? null;
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

const USERS = `${GRAPH}v1.0/users`;
const MICROSOFT_FIRST = `${USERS}?$top=999&$select=id,displayName,mail,department,jobTitle,officeLocation,accountEnabled,userType&$expand=manager($select=id)`;

/** Shared mailboxes and rooms are normally accounts that are turned off, so leaving those out covers most of them. */
function microsoftUser(u: Raw): Parsed {
  const id = text(u.id);
  if (!id) return "bad";
  if (text(u.userType)?.toLowerCase() === "guest") return "guest";
  if (u.accountEnabled === false) return "off";
  const managerId = text((u.manager as Raw | undefined)?.id) ?? undefined;
  const jobTitle = text(u.jobTitle);
  return {
    managerId,
    entry: {
      directoryId: id,
      name: text(u.displayName) ?? "",
      email: email(u.mail),
      department: text(u.department),
      jobTitle,
      location: text(u.officeLocation),
      managerEmail: null,
      unclear: u.accountEnabled !== true || (!jobTitle && !managerId),
    },
  };
}

const GOOGLE_FIRST =
  "https://admin.googleapis.com/admin/directory/v1/users?customer=my_customer&viewType=admin_view&maxResults=500&fields=" +
  encodeURIComponent("nextPageToken,users(id,customerId,primaryEmail,name/fullName,suspended,archived,organizations,relations,locations)");

function googleUser(u: Raw, customerId: string): Parsed {
  const id = text(u.id);
  if (!id || u.customerId !== customerId) return "bad";
  if (u.suspended === true || u.archived === true) return "off";
  const organizations = list(u.organizations);
  const job = organizations.find((o) => o.primary === true) ?? organizations[0];
  const jobTitle = text(job?.title);
  const locations = list(u.locations);
  const managerEmail = email(list(u.relations).find((r) => r.type === "manager")?.value);
  return {
    entry: {
      directoryId: id,
      name: text((u.name as Raw | undefined)?.fullName) ?? "",
      email: email(u.primaryEmail),
      department: text(job?.department),
      jobTitle,
      location: text((locations.find((l) => l.type === "desk") ?? locations[0])?.area),
      managerEmail,
      unclear: !jobTitle && !managerEmail,
    },
  };
}

/** Enough for the largest directories, and an end to one that loops. */
const MAX_PAGES = 1000;
const MAX_MILLISECONDS = 50_000;
const BUSY = /rate|quota/i;

/** Everyone in the directory, or a reason. `directoryOrgId` is the organization that was connected. */
export async function readDirectory(
  settings: DirectorySettings,
  directoryOrgId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<DirectoryRead> {
  const failed = { ok: false, reason: "failed" } as const;
  const microsoft = settings.provider === "microsoft";
  const until = Date.now() + MAX_MILLISECONDS;
  const people = new Map<string, Exclude<Parsed, string>>();
  const seen = new Set<string>();
  let guests = 0;
  let turnedOff = 0;
  let url: string | null = microsoft ? MICROSOFT_FIRST : GOOGLE_FIRST;
  while (url) {
    if (seen.has(url) || seen.size >= MAX_PAGES || Date.now() > until) return failed;
    seen.add(url);
    const { status, body } = await getJson(fetcher, url, { headers: { authorization: `Bearer ${accessToken}` } });
    if (status === 401) return { ok: false, reason: "ended" };
    if (status === 403) {
      const reason = list((body?.error as Raw | undefined)?.errors)[0]?.reason;
      return typeof reason === "string" && BUSY.test(reason) ? failed : { ok: false, reason: "not-admin" };
    }
    // Google leaves `users` out of a page with nobody on it.
    const page: unknown = microsoft ? body?.value : (body?.users ?? []);
    if (status !== 200 || !body || !Array.isArray(page)) return failed;
    for (const raw of page) {
      const user = raw && typeof raw === "object" ? (microsoft ? microsoftUser(raw as Raw) : googleUser(raw as Raw, directoryOrgId)) : "bad";
      if (user === "bad") return failed;
      if (user === "guest") guests++;
      else if (user === "off") turnedOff++;
      else people.set(user.entry.directoryId, user);
    }
    const next: unknown = microsoft ? body["@odata.nextLink"] : body.nextPageToken;
    if (next === undefined || next === null || next === "") url = null;
    // The key only ever goes to the staff list, whatever address a page names.
    else if (typeof next !== "string" || (microsoft && !next.startsWith(`${USERS}?`))) return failed;
    else url = microsoft ? next : `${GOOGLE_FIRST}&pageToken=${encodeURIComponent(next)}`;
  }
  // The administrator who connected is in it, so nobody at all means something went wrong.
  if (!people.size) return failed;
  const entries = [...people.values()].map(({ entry, managerId }) => (managerId ? { ...entry, managerEmail: people.get(managerId)?.entry.email ?? null } : entry));
  return { ok: true, entries, leftOut: { guests, turnedOff } };
}
