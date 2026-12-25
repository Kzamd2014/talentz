import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getShareable } from "@/lib/data/template-library";
import { isUuid } from "@/lib/ids";
import { PACK_LIMITS, serializePack } from "@/lib/packs/format";

/** The chosen templates (`?id=...&id=...`) as one file: questions and suggested actions only. */
export async function GET(request: Request) {
  const practitioner = await requirePractitioner();
  const ids = [...new Set(new URL(request.url).searchParams.getAll("id"))];
  if (!ids.length || ids.length > PACK_LIMITS.templates) {
    return new Response(null, { status: 303, headers: { Location: "/dashboard/templates?done=choose" } });
  }
  const templates = await getShareable(getDb(), practitioner.orgId, ids.filter(isUuid));
  if (!templates.length) return new Response("Not found", { status: 404 });
  const slug = templates[0].name.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60);
  const file = templates.length === 1 && slug ? `talentz-template-${slug}.json` : "talentz-templates.json";
  return new Response(serializePack(templates), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
