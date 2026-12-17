import { apiError, apiJson, apiKeyRole, withApiKey } from "@/lib/api/v1";
import { isUuid } from "@/lib/ids";

const NOT_FOUND = "No key role with this id.";

/** A key role and its successors with their readiness. No notes. */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/key-roles/[id]">) {
  return withApiKey(request, "read", async (caller) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, NOT_FOUND);
    const role = await apiKeyRole(caller.orgId, id);
    return role ? apiJson({ keyRole: role }) : apiError(404, NOT_FOUND);
  });
}
