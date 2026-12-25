import Link from "next/link";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPlanActions } from "@/lib/data/plan-actions";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { DUE_SOON_DAYS, dueGroup } from "@/lib/plan/progress";

const count = (n: number) => `${n} ${n === 1 ? "action is" : "actions are"}`;

/** On Home: what needs attention, or nothing when nothing does. */
export async function ActionsNotice() {
  const practitioner = await requirePractitioner();
  const today = isoDay(new Date());
  const groups = (await listPlanActions(getDb(), practitioner.orgId)).map((a) => dueGroup(a, today));
  const overdue = groups.filter((g) => g === "overdue").length;
  const soon = groups.filter((g) => g === "soon").length;
  if (!overdue && !soon) return null;
  const parts = [overdue ? `${count(overdue)} overdue` : "", soon ? `${overdue ? `${soon} ${soon === 1 ? "is" : "are"}` : count(soon)} due in the next ${DUE_SOON_DAYS} days` : ""].filter(Boolean);
  return (
    <p className="rounded-xl border bg-card p-4 text-sm shadow-sm" data-testid="actions-notice">
      {parts.join(", and ")}.{" "}
      <Link href="/dashboard/actions" className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        See actions
      </Link>
    </p>
  );
}
