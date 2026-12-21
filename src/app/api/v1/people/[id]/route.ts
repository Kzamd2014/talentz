import { getDb } from "@/db";
import { apiError, apiJson, apiPeople, readJson, withApiKey } from "@/lib/api/v1";
import { getPerson, removePerson, updatePerson } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { personFromBody } from "../write";

const NOT_FOUND = "No one with this id is on your people list.";

export async function GET(request: Request, { params }: RouteContext<"/api/v1/people/[id]">) {
  return withApiKey(request, "read", async (caller) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, NOT_FOUND);
    const [found] = await apiPeople(caller.orgId, { limit: 1, offset: 0 }, id);
    return found ? apiJson({ person: found }) : apiError(404, NOT_FOUND);
  });
}

/** Change someone's name, email, job title or team. Fields left out stay as they are. */
export async function PATCH(request: Request, { params }: RouteContext<"/api/v1/people/[id]">) {
  return withApiKey(request, "write", async (caller) => {
    const { id } = await params;
    if (!isUuid(id)) return apiError(404, NOT_FOUND);
    const body = await readJson(request);
    if (!body) return apiError(400, "Send a JSON object.");
    const current = await getPerson(getDb(), caller.orgId, id);
    if (!current) return apiError(404, NOT_FOUND);
    // In pseudonymous mode a name or email change would link this id's code to them, as in the app.
    if (caller.pseudonymous && (body.name !== undefined || body.email !== undefined)) {
      return apiError(422, "Pseudonymous mode is on: names and emails can't be changed through the API.");
    }
    const read = await personFromBody(caller.orgId, body, true);
    if (!read.ok) return apiError(422, read.error);
    const result = await updatePerson(getDb(), caller.orgId, id, {
      name: read.person.name,
      email: read.person.email,
      jobTitle: body.jobTitle === undefined ? current.jobTitle : read.person.jobTitle,
      level: read.person.level,
      location: read.person.location,
      teamId: read.teamId === undefined ? current.teamId : read.teamId,
    });
    if (!result.ok) return apiError(result.reason === "email-taken" ? 409 : 404, result.reason === "email-taken" ? "Someone on the list already has this email." : NOT_FOUND);
    const [updated] = await apiPeople(caller.orgId, { limit: 1, offset: 0 }, id);
    return apiJson({ person: updated });
  });
}

/** Remove someone from the people list, with their development plans. */
export async function DELETE(request: Request, { params }: RouteContext<"/api/v1/people/[id]">) {
  return withApiKey(request, "write", async (caller) => {
    const { id } = await params;
    if (!isUuid(id) || !(await removePerson(getDb(), caller.orgId, id))) return apiError(404, NOT_FOUND);
    return new Response(null, { status: 204 });
  });
}
