"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { setReportShowsMap } from "@/lib/data/change-report";
import { isUuid } from "@/lib/ids";

/** Include the private stakeholder map in the change report, or leave it out (the default). */
export async function setReportMapAction(changeId: string, on: boolean): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  const gone = { error: "This change no longer exists." };
  if (!isUuid(String(changeId))) return gone;
  if (!(await setReportShowsMap(getDb(), practitioner.orgId, changeId, on === true))) return gone;
  const path = `/dashboard/changes/${changeId}/report`;
  revalidatePath(path);
  redirect(`${path}?done=${on === true ? "map-on" : "map-off"}`);
}
