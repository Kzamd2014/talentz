import { getDb } from "@/db";
import { apiError, apiJson, apiTeams, readJson, withApiKey } from "@/lib/api/v1";
import { createTeam } from "@/lib/data/people";
import { validateTeam } from "@/lib/people/validate";

export async function GET(request: Request) {
  return withApiKey(request, "read", async (caller) => apiJson({ teams: await apiTeams(caller.orgId) }));
}

/** Add a team: a name and, optionally, the survey groups that make it up. */
export async function POST(request: Request) {
  return withApiKey(request, "write", async (caller) => {
    const body = await readJson(request);
    if (!body) return apiError(400, "Send a JSON object.");
    const tags = Array.isArray(body.groupTags) ? body.groupTags.filter((t) => typeof t === "string").join(",") : "";
    const checked = validateTeam({ name: body.name, groupTags: tags });
    if (!checked.ok) return apiError(422, Object.values(checked.errors).join(" "));
    const result = await createTeam(getDb(), caller.orgId, checked.team);
    if (!result.ok) {
      if (result.reason === "name-taken") return apiError(409, "Another team already has this name.");
      if (result.reason === "tag-taken") return apiError(409, `The survey group "${result.tag}" already belongs to ${result.team}.`);
      return apiError(404, "Your organization could not be found.");
    }
    const team = (await apiTeams(caller.orgId)).find((t) => t.id === result.id);
    return apiJson({ team }, 201);
  });
}
