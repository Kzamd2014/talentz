import { apiError, apiJson, apiTalentReview, withApiKey } from "@/lib/api/v1";
import { isUuid } from "@/lib/ids";

const NOT_FOUND = "No talent review with this id.";

/** A talent review with each person's placement on the 9-box grid. No notes or managers' proposals. */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/talent-reviews/[id]">) {
  return withApiKey(request, "read", async (caller) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, NOT_FOUND);
    const review = await apiTalentReview(caller.orgId, id);
    return review ? apiJson({ talentReview: review }) : apiError(404, NOT_FOUND);
  });
}
