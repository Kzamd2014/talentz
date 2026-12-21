"use server";

import { listFairnessFields, setPersonFairness } from "@/lib/data/fairness-fields";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import {
  addPerson,
  createTeam,
  deleteTeam,
  pastePeople,
  type PersonResult,
  removePerson,
  setTeamManagers,
  type TeamResult,
  updatePerson,
  updateTeam,
} from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import {
  type FieldErrors,
  MAX_PEOPLE_PER_PASTE,
  type PasteProblem,
  parsePeopleList,
  type PersonField,
  type TeamField,
  validatePerson,
  validatePersonEdit,
  validateTeam,
} from "@/lib/people/validate";
import { isPseudonymous } from "@/lib/data/pseudonyms";

const PATH = "/dashboard/people";

export type FormState<F extends string> = {
  error?: string;
  fieldErrors?: FieldErrors<F>;
  /** What was typed, so a refused form keeps it. */
  values?: Partial<Record<F, string>>;
  /** Bumped after each save, so an add form clears. */
  saved?: number;
  message?: string;
};
export type TeamFormState = FormState<TeamField>;
export type PersonFormState = FormState<PersonField>;
export type PasteState = { error?: string; message?: string; problems?: PasteProblem[]; text?: string; saved?: number };

const text = (form: FormData, key: string) => (typeof form.get(key) === "string" ? String(form.get(key)) : "");

const TEAM_GONE = "This team no longer exists. Reload the page.";
const PERSON_GONE = "This person is no longer on the list. Reload the page.";

function teamRefusal(result: Exclude<TeamResult, { ok: true }>): Pick<TeamFormState, "error" | "fieldErrors"> {
  if (result.reason === "name-taken") return { fieldErrors: { name: "Another team already has this name." } };
  if (result.reason === "tag-taken")
    return { fieldErrors: { groupTags: `The survey group "${result.tag}" already belongs to ${result.team}. Each group can be in one team.` } };
  return { error: TEAM_GONE };
}

/** Add a team. */
export async function createTeamAction(prev: TeamFormState, form: FormData): Promise<TeamFormState> {
  const practitioner = await requirePractitioner();
  const values = { name: text(form, "name"), groupTags: text(form, "groupTags") };
  const checked = validateTeam(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values, saved: prev.saved };
  const result = await createTeam(getDb(), practitioner.orgId, checked.team);
  if (!result.ok) return { ...teamRefusal(result), values, saved: prev.saved };
  revalidatePath(PATH);
  return { saved: (prev.saved ?? 0) + 1, message: `${checked.team.name} was added.` };
}

export async function updateTeamAction(teamId: string, _prev: TeamFormState, form: FormData): Promise<TeamFormState> {
  const practitioner = await requirePractitioner();
  const values = { name: text(form, "name"), groupTags: text(form, "groupTags") };
  if (!isUuid(String(teamId))) return { error: TEAM_GONE, values };
  const checked = validateTeam(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await updateTeam(getDb(), practitioner.orgId, teamId, checked.team);
  if (!result.ok) return { ...teamRefusal(result), values };
  revalidatePath(PATH);
  redirect(`${PATH}?done=team-saved`);
}

export async function deleteTeamAction(teamId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(teamId)) || !(await deleteTeam(getDb(), practitioner.orgId, teamId))) return { error: TEAM_GONE };
  revalidatePath(PATH);
  redirect(`${PATH}?done=team-removed`);
}

/** Choose which managers look after a team. Owners only. */
export async function setTeamManagersAction(teamId: string, _prev: { error?: string; message?: string }, form: FormData) {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (!isUuid(String(teamId))) return { error: TEAM_GONE };
  const ids = form.getAll("managerId").map(String).filter((id) => id.length > 0 && id.length <= 100);
  const result = await setTeamManagers(getDb(), practitioner.orgId, practitioner.userId, teamId, ids);
  if (result === "not-owner") return { error: ONLY_OWNERS };
  if (result === "not-found") return { error: TEAM_GONE };
  if (result === "not-manager") return { error: "Someone you chose is no longer a manager here. Reload the page." };
  revalidatePath(PATH);
  return { message: ids.length ? "Managers saved." : "This team has no manager now." };
}

function personValues(form: FormData) {
  const fairness: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (key.startsWith("fairness:") && isUuid(key.slice(9)) && typeof value === "string") fairness[key.slice(9)] = value.slice(0, 100);
  }
  return {
    name: text(form, "name"),
    email: text(form, "email"),
    team: text(form, "team"),
    jobTitle: text(form, "jobTitle"),
    level: text(form, "level"),
    location: text(form, "location"),
    fairness,
  };
}

/** Check the fairness values before anything is saved, so a refused value never leaves a half-saved person. */
async function fairnessOk(orgId: string, values: ReturnType<typeof personValues>) {
  if (Object.keys(values.fairness).length === 0) return true;
  const fields = new Map((await listFairnessFields(getDb(), orgId)).map((f) => [f.id, f.choices]));
  return Object.entries(values.fairness).every(([id, v]) => fields.has(id) && (v === "" || fields.get(id)!.includes(v)));
}

/** Save the fairness fields sent with the form, if any. Only fields of this organization, only their choices. */
async function saveFairness(orgId: string, personId: string, values: ReturnType<typeof personValues>) {
  if (Object.keys(values.fairness).length === 0) return true;
  return (await setPersonFairness(getDb(), orgId, personId, values.fairness)) === "ok";
}

const FAIRNESS_CHANGED = "The fairness fields have changed since this page loaded. Reload the page and try again.";

function personRefusal(result: Exclude<PersonResult, { ok: true }>): Pick<PersonFormState, "error" | "fieldErrors"> {
  if (result.reason === "email-taken") return { fieldErrors: { email: "Someone on the list already has this email." } };
  if (result.reason === "no-team") return { fieldErrors: { team: "That team no longer exists. Choose another." } };
  return { error: PERSON_GONE };
}

/** A team id that isn't a uuid is refused here; the data layer checks it's in this organization. */
function checkTeamId<T>(values: ReturnType<typeof personValues>, checked: { ok: true; person: T } | { ok: false; errors: FieldErrors<PersonField> }) {
  const teamId = values.team === "" ? null : values.team;
  if (teamId && !isUuid(teamId)) return { ok: false as const, errors: { ...(checked.ok ? {} : checked.errors), team: "Choose a team from the list." } };
  if (!checked.ok) return checked;
  return { ok: true as const, person: { ...checked.person, teamId } };
}

function checkPerson(values: ReturnType<typeof personValues>) {
  return checkTeamId(values, validatePerson(values));
}

/** Add someone to the people list. Sends nothing to them. */
export async function addPersonAction(prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const practitioner = await requirePractitioner();
  const values = personValues(form);
  const checked = checkPerson(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values, saved: prev.saved };
  if (!(await fairnessOk(practitioner.orgId, values))) return { error: FAIRNESS_CHANGED, values, saved: prev.saved };
  const result = await addPerson(getDb(), practitioner.orgId, checked.person);
  if (!result.ok) return { ...personRefusal(result), values, saved: prev.saved };
  if (!(await saveFairness(practitioner.orgId, result.id, values))) return { error: FAIRNESS_CHANGED, saved: prev.saved };
  revalidatePath(PATH);
  // In pseudonymous mode the page shows codes, so the message does too.
  const who = (await isPseudonymous(getDb(), practitioner.orgId)) ? result.code : checked.person.name;
  return { saved: (prev.saved ?? 0) + 1, message: `${who} was added.` };
}

export async function updatePersonAction(personId: string, _prev: PersonFormState, form: FormData): Promise<PersonFormState> {
  const practitioner = await requirePractitioner();
  const values = personValues(form);
  if (!isUuid(String(personId))) return { error: PERSON_GONE, values };
  // In pseudonymous mode the form can't show the name and email, so blank keeps them.
  const keepBlank = await isPseudonymous(getDb(), practitioner.orgId);
  const checked = checkTeamId(values, validatePersonEdit(values, keepBlank));
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  // A new email would let a non-owner send the person's own page, with their name, to themselves.
  if (keepBlank && practitioner.role !== "owner" && (checked.person.name || checked.person.email)) {
    return { error: "While pseudonymous mode is on, only an owner can change a name or email.", values };
  }
  const result = await updatePerson(getDb(), practitioner.orgId, personId, checked.person);
  if (!result.ok) return { ...personRefusal(result), values };
  if (!(await saveFairness(practitioner.orgId, personId, values))) return { error: FAIRNESS_CHANGED, values };
  revalidatePath(PATH);
  redirect(`${PATH}?done=person-saved`);
}

/** Remove someone from the people list. The activity record doesn't name them. */
export async function removePersonAction(personId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(personId)) || !(await removePerson(getDb(), practitioner.orgId, personId))) return { error: PERSON_GONE };
  await recordActivity(getDb(), practitioner, "person_removed");
  revalidatePath(PATH);
  redirect(`${PATH}?done=person-removed`);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Add or update people from a list pasted from a spreadsheet. Bad rows are reported by line and skipped. */
export async function pastePeopleAction(prev: PasteState, form: FormData): Promise<PasteState> {
  const practitioner = await requirePractitioner();
  const pasted = text(form, "people");
  if (pasted.length > 500_000) return { error: "That list is too long. Paste up to 2,000 people at a time.", saved: prev.saved };
  const { people, problems, tooMany } = parsePeopleList(pasted);
  if (tooMany) return { error: `Paste up to ${MAX_PEOPLE_PER_PASTE.toLocaleString("en")} people at a time.`, text: pasted, saved: prev.saved };
  if (!people.length)
    return { error: "No one to add. Put one person on each line: name, email, then team and job title if you have them.", problems, text: pasted, saved: prev.saved };
  // In pseudonymous mode only an owner may update people by paste: an update shows up under a code,
  // which would link that code to the email pasted.
  const ownerOnly = practitioner.role !== "owner" && (await isPseudonymous(getDb(), practitioner.orgId));
  const summary = await pastePeople(getDb(), practitioner.orgId, people, { updateKnown: !ownerOnly });
  if (!summary) return { error: "Your organization could not be found. Reload the page.", text: pasted, saved: prev.saved };
  revalidatePath(PATH);
  const parts = [`${plural(summary.added, "person", "people")} added`, `${summary.updated} updated`];
  if (summary.leftAlone)
    parts.push(`${plural(summary.leftAlone, "person was", "people were")} already on the list and left as they were (only an owner can update people while pseudonymous mode is on)`);
  if (summary.teamsCreated.length) parts.push(`new ${summary.teamsCreated.length === 1 ? "team" : "teams"}: ${summary.teamsCreated.join(", ")}`);
  const skipped = problems.length ? ` ${plural(problems.length, "line was", "lines were")} skipped; see below.` : "";
  return { message: `${parts.join(", ")}.${skipped}`, problems, saved: (prev.saved ?? 0) + 1 };
}
