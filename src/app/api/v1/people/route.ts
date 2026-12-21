import { getDb } from "@/db";
import { apiError, apiJson, apiPeople, paging, readJson, withApiKey } from "@/lib/api/v1";
import { addPerson } from "@/lib/data/people";
import { personFromBody } from "./write";

/** The people list. In pseudonymous mode, codes instead of names and no emails. */
export async function GET(request: Request) {
  return withApiKey(request, "read", async (caller) => apiJson({ people: await apiPeople(caller.orgId, paging(request)) }));
}

/** Add someone to the people list. Sends nothing to them and creates no survey invite. */
export async function POST(request: Request) {
  return withApiKey(request, "write", async (caller) => {
    const body = await readJson(request);
    if (!body) return apiError(400, "Send a JSON object.");
    const read = await personFromBody(caller.orgId, body, false);
    if (!read.ok) return apiError(422, read.error);
    const result = await addPerson(getDb(), caller.orgId, {
      name: read.person.name!,
      email: read.person.email!,
      jobTitle: read.person.jobTitle,
      level: read.person.level ?? null,
      location: read.person.location ?? null,
      teamId: read.teamId ?? null,
    });
    if (!result.ok) return apiError(result.reason === "email-taken" ? 409 : 422, result.reason === "email-taken" ? "Someone on the list already has this email." : "That team no longer exists.");
    const [created] = await apiPeople(caller.orgId, { limit: 1, offset: 0 }, result.id);
    return apiJson({ person: created }, 201);
  });
}
