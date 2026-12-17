import { apiJson, apiTalentReviews, withApiKey } from "@/lib/api/v1";

/** Talent reviews and how many people each places. */
export async function GET(request: Request) {
  return withApiKey(request, "read", async (caller) => apiJson({ talentReviews: await apiTalentReviews(caller.orgId) }));
}
