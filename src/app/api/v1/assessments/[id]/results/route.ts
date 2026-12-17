import { apiError, apiJson, apiResults, withApiKey } from "@/lib/api/v1";
import { isUuid } from "@/lib/ids";

/**
 * A finished survey's results, exactly as a share link shows them: the
 * 5-response floor, groups only where they can't be worked out by
 * subtraction, and theme names instead of comments.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/assessments/[id]/results">) {
  return withApiKey(request, "read", async (caller) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, "No survey with this id.");
    const results = await apiResults(caller.orgId, id);
    if (results.state === "not-found") return apiError(404, "No survey with this id.");
    if (results.state === "open") return apiError(409, "Results are available once the survey has closed.");
    if (results.state === "locked") return apiJson({ state: "locked", message: `Fewer than ${results.needed} people answered, so nothing is shown.` });
    return apiJson(results);
  });
}
