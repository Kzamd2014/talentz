"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { previewTeamMessage, setChannelReminders } from "@/lib/data/channels";
import { isUuid } from "@/lib/ids";

export type ChannelPreview = { error?: string; messages?: { label: string; text: string }[] };

/** Turn "Also remind in the team channel" on or off for one survey. */
export async function setChannelRemindersAction(assessmentId: string, on: boolean): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  const ok = await setChannelReminders(getDb(), practitioner.orgId, assessmentId, on === true);
  if (!ok) return { error: "This assessment no longer exists." };
  revalidatePath(`/dashboard/assessments/${assessmentId}/people`);
  return {};
}

/** The three messages this survey would post, in the practitioner's time zone. */
export async function previewChannelAction(assessmentId: string, timeZone: string): Promise<ChannelPreview> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  const tz = String(timeZone).slice(0, 64);
  const messages: { label: string; text: string }[] = [];
  for (const [kind, label] of [
    ["opening", "When it opens"],
    ["reminder", "With each reminder"],
    ["closing-soon", "The day before it closes"],
  ] as const) {
    const text = await previewTeamMessage(getDb(), practitioner.orgId, assessmentId, kind, tz);
    if (text === null) return { error: "This assessment no longer exists." };
    messages.push({ label, text });
  }
  return { messages };
}
