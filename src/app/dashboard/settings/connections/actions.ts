"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { disconnectDirectory, startConnection } from "@/lib/data/directory";
import { isDemo } from "@/lib/demo";
import { DIRECTORY_LABELS, isDirectoryProvider } from "@/lib/directory/providers";

const DEMO_OFF = "Connecting a staff directory is turned off in the demo.";

export type StartState = { error?: string };

/** Send an owner to Microsoft or Google to approve read-only access. */
export async function startConnectionAction(_prev: StartState, form: FormData): Promise<StartState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: DEMO_OFF };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const provider = form.get("provider");
  const url = isDirectoryProvider(provider)
    ? await startConnection(getDb(), { userId: practitioner.userId, orgId: practitioner.orgId }, provider)
    : null;
  if (!url) return { error: "That connection isn't set up on this Talentz." };
  redirect(url);
}

/** Delete the saved access. People already on the list stay. */
export async function disconnectDirectoryAction(): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: DEMO_OFF };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const provider = await disconnectDirectory(getDb(), practitioner.orgId);
  if (provider) await recordActivity(getDb(), practitioner, "directory_disconnected", { text: DIRECTORY_LABELS[provider] });
  revalidatePath("/dashboard/settings/connections");
  return {};
}
