import { apiJson, apiKeyRoles, withApiKey } from "@/lib/api/v1";

/** Key roles in the succession plan, with their holder and bench strength. */
export async function GET(request: Request) {
  return withApiKey(request, "read", async (caller) => apiJson({ keyRoles: await apiKeyRoles(caller.orgId) }));
}
