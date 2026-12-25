import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getChangeDeck, getResultsDeck } from "@/lib/data/slides";
import { isUuid } from "@/lib/ids";
import { SLIDES_TYPE, slidesFileName } from "@/lib/slides/file";

/** A report as a PowerPoint file. Made on request and never stored. */
export async function GET(_request: Request, { params }: RouteContext<"/dashboard/slides/[kind]/[id]">) {
  const practitioner = await requirePractitioner();
  const { kind, id } = await params;
  const makeDeck = kind === "results" ? getResultsDeck : kind === "change" ? getChangeDeck : null;
  if (!makeDeck || !isUuid(id)) return new Response("Not found", { status: 404 });
  const deck = await makeDeck(getDb(), practitioner.orgId, practitioner.orgName, id);
  if (!deck) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(deck.file), {
    headers: {
      "Content-Type": SLIDES_TYPE,
      "Content-Disposition": `attachment; filename="${slidesFileName(deck.name)}"`,
      "Cache-Control": "no-store",
    },
  });
}
