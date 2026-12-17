import { apiAssessments, apiJson, withApiKey } from "@/lib/api/v1";

/** Surveys and their state. Results are a separate call, once a survey has finished. */
export async function GET(request: Request) {
  return withApiKey(request, "read", async (caller) => apiJson({ assessments: await apiAssessments(caller.orgId) }));
}
