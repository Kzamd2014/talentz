"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { disconnectDirectory, startConnection } from "@/lib/data/directory";
import { connectDemoDirectory } from "@/lib/data/directory-demo";
import { isDemo } from "@/lib/demo";
import { directoryName } from "@/lib/directory/demo";
import { isDirectoryProvider } from "@/lib/directory/providers";

export type StartState = { error?: string };

/** Send an owner to Microsoft or Google to approve read-only access. In the demo, connect its made-up directory instead. */
export async function startConnectionAction(_prev: StartState, form: FormData): Promise<StartState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) {
    const made = await connectDemoDirectory(getDb(), { userId: practitioner.userId, orgId: practitioner.orgId });
    if (made) await recordActivity(getDb(), practitioner, "directory_connected", { text: directoryName("microsoft") });
    redirect("/dashboard/settings/connections?result=connected");
  }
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
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const provider = await disconnectDirectory(getDb(), practitioner.orgId);
  if (provider) await recordActivity(getDb(), practitioner, "directory_disconnected", { text: directoryName(provider) });
  revalidatePath("/dashboard/settings/connections");
  return {};
}
