import Link from "next/link";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listDueSurveys } from "@/lib/data/training";
import { isoDay } from "@/lib/dev-plans/check-ins";

const NAME = { before: "“before”", after: "“right after”", later: "later" } as const;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** On Home: training surveys that should be out within a week, or already. Nothing when there are none. */
export async function TrainingNotice() {
  const practitioner = await requirePractitioner();
  const due = await listDueSurveys(getDb(), practitioner.orgId, isoDay(new Date()), 7);
  if (due.length === 0) return null;
  return (
    <ul className="space-y-1.5 rounded-xl border bg-card p-4 text-sm shadow-sm" data-testid="training-notice">
      {due.map((d) => (
        <li key={d.trainingId}>
          <Link
            href={`/dashboard/training/${d.trainingId}`}
            className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {d.name}
          </Link>
          : send the {NAME[d.stage]} survey around {day(d.dueOn)}.
        </li>
      ))}
    </ul>
  );
}
