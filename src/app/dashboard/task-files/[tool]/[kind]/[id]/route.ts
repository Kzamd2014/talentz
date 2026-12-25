import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { planTasks } from "@/lib/data/task-files";
import { isUuid } from "@/lib/ids";
import { isTaskPlan, isTaskTool, taskFile } from "@/lib/tasks/file";

/** A saved plan as a file Asana or Jira can import. Talentz sends nothing to either. */
export async function GET(_request: Request, { params }: RouteContext<"/dashboard/task-files/[tool]/[kind]/[id]">) {
  const practitioner = await requirePractitioner();
  const { tool, kind, id } = await params;
  if (!isTaskTool(tool) || !isTaskPlan(kind) || !isUuid(id)) return new Response("Not found", { status: 404 });
  const plan = await planTasks(getDb(), practitioner.orgId, kind, id);
  if (!plan?.tasks.length) return new Response("Not found", { status: 404 });
  return new Response(taskFile(tool, plan.tasks), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${tool}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
