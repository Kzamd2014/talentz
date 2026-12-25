"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { LIMITS } from "@/lib/builder/draft";
import { addTemplates, alreadyHere, assessmentAsTemplate, deleteTemplate, listLibrary, MAX_OWN_TEMPLATES } from "@/lib/data/template-library";
import { isUuid } from "@/lib/ids";
import { type PackTemplate, parsePack, plainText } from "@/lib/packs/format";

const FULL = `You can keep up to ${MAX_OWN_TEMPLATES} templates of your own. Delete some you no longer need first.`;

export type SaveTemplateState = { error?: string; fieldErrors?: { name?: string; description?: string }; values?: { name: string; description: string } };

/** Save an assessment's questions as one of the organization's templates. */
export async function saveTemplateAction(assessmentId: string, _previous: SaveTemplateState, form: FormData): Promise<SaveTemplateState> {
  const practitioner = await requirePractitioner();
  const values = { name: plainText(form.get("name")), description: plainText(form.get("description")) };
  const fieldErrors: SaveTemplateState["fieldErrors"] = {};
  if (!values.name) fieldErrors.name = "Give the template a name.";
  else if (values.name.length > LIMITS.name) fieldErrors.name = `Keep the name under ${LIMITS.name} characters.`;
  if (values.description.length > LIMITS.description) fieldErrors.description = `Keep the description under ${LIMITS.description} characters.`;
  if (fieldErrors.name || fieldErrors.description) return { fieldErrors, values };
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists.", values };
  const db = getDb();
  const made = await assessmentAsTemplate(db, practitioner.orgId, assessmentId, values);
  if (!made) return { error: "This assessment no longer exists.", values };
  const { content } = made.template;
  if (!content.competencies.length && !content.extraQuestions?.length && !content.commentQuestions.length) return { error: "Add questions to this assessment first.", values };
  const added = await addTemplates(db, practitioner.orgId, [made.template]);
  if (!added.ok) return { error: added.reason === "full" ? FULL : "Your organization could not be found. Reload the page.", values };
  revalidatePath("/dashboard/templates");
  redirect(`/dashboard/templates/${added.ids[0]}?done=saved`);
}

export async function deleteTemplateAction(id: string): Promise<{ error?: string } | undefined> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(id)) || !(await deleteTemplate(getDb(), practitioner.orgId, id))) return { error: "That template is no longer there." };
  revalidatePath("/dashboard/templates");
  redirect("/dashboard/templates?done=deleted");
}

export type PackPreview =
  | { ok: false; errors: string[] }
  | { ok: true; templates: { template: PackTemplate; notes: string[]; here: "same" | "same-name" | null }[] };

/** What is in a file someone sent. Saves nothing. */
export async function previewPackAction(file: string): Promise<PackPreview> {
  const practitioner = await requirePractitioner();
  const parsed = parsePack(file);
  if (!parsed.ok) return parsed;
  const library = (await listLibrary(getDb(), practitioner.orgId)).filter((t) => t.own);
  return {
    ok: true,
    templates: parsed.templates.map((template, i) => ({ template, notes: parsed.notes[i], here: alreadyHere(library, template) })),
  };
}

export type ImportPackState = { ok: true; added: { id: string; name: string }[] } | { ok: false; errors: string[] };

/** Add the chosen templates (by their place in the file). The file is read and checked again here. */
export async function importPackAction(file: string, chosen: number[]): Promise<ImportPackState> {
  const practitioner = await requirePractitioner();
  const parsed = parsePack(file);
  if (!parsed.ok) return parsed;
  const wanted = new Set(Array.isArray(chosen) ? chosen : []);
  const templates = parsed.templates.filter((_, i) => wanted.has(i));
  if (!templates.length) return { ok: false, errors: ["Tick at least one template to add."] };
  const added = await addTemplates(getDb(), practitioner.orgId, templates);
  if (!added.ok) return { ok: false, errors: [added.reason === "full" ? FULL : "Your organization could not be found. Reload the page."] };
  revalidatePath("/dashboard/templates");
  return { ok: true, added: added.ids.map((id, i) => ({ id, name: templates[i].name })) };
}
