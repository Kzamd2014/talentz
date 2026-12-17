import { apiError, apiFeedback360Results, apiJson, withApiKey } from "@/lib/api/v1";
import { isUuid } from "@/lib/ids";

const NOT_FOUND = "No 360 with this id.";

/**
 * A finished 360's results, as the practitioner's report shows them: the
 * 5-response floor, rater sets only where they can't be worked out by
 * subtraction, and theme names instead of comments.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/feedback-360s/[id]/results">) {
  return withApiKey(request, "read", async (caller) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, NOT_FOUND);
    const results = await apiFeedback360Results(caller.orgId, id);
    if (results.state === "not-found") return apiError(404, NOT_FOUND);
    if (results.state === "open") return apiError(409, "Results are available once the 360 has closed.");
    if (results.state === "locked") return apiJson({ state: "locked", message: `Fewer than ${results.needed} raters answered, so nothing is shown.` });
    return apiJson(results);
  });
}
