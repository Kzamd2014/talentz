import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { rolesForFile } from "@/lib/data/role-profiles";
import { EXAMPLE_PROFILES } from "@/lib/roles/examples";
import { rolesFile } from "@/lib/roles/file";

/** The organization's roles as a CSV, or (?example) the example roles to copy the layout from. Nothing about people. */
export async function GET(request: Request) {
  const practitioner = await requirePractitioner();
  const example = new URL(request.url).searchParams.has("example");
  const roles = example ? EXAMPLE_PROFILES : await rolesForFile(getDb(), practitioner.orgId);
  // The mark at the start tells Excel the file is UTF-8.
  return new Response(`\uFEFF${rolesFile(roles)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${example ? "example-roles" : "roles"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
