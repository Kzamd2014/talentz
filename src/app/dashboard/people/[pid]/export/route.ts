import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { exportPerson, recordPersonExport } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { isPseudonymous } from "@/lib/data/pseudonyms";

/**
 * Everything Talentz holds about one person on the people list, as a
 * readable file, so it can be given to them before they are removed.
 */
export async function GET(_request: Request, { params }: RouteContext<"/dashboard/people/[pid]/export">) {
  const practitioner = await requirePractitioner();
  const { pid } = await params;
  // The download holds the real name and email, so in pseudonymous mode only an owner gets it.
  if (practitioner.role !== "owner" && (await isPseudonymous(getDb(), practitioner.orgId))) {
    return new Response("Only an owner can download this while pseudonymous mode is on.", { status: 403 });
  }
  const data = isUuid(pid) ? await exportPerson(getDb(), practitioner.orgId, pid) : null;
  if (!data) return new Response("Not found", { status: 404 });
  await recordPersonExport(getDb(), practitioner, pid);
  const file = `talentz-${data.person.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "person"}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
