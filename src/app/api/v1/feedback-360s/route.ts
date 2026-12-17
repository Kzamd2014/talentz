import { apiFeedback360s, apiJson, withApiKey } from "@/lib/api/v1";

/** 360s and the person each is about. Results are a separate call, once a 360 has finished. */
export async function GET(request: Request) {
  return withApiKey(request, "read", async (caller) => apiJson({ feedback360s: await apiFeedback360s(caller.orgId) }));
}
