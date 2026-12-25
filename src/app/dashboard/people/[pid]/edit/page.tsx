import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPlansForPerson } from "@/lib/data/dev-plans";
import { getPersonFairness, listFairnessFields } from "@/lib/data/fairness-fields";
import { getPerson, listTeams } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { RevealName } from "@/components/reveal-name";
import { revealNameAction } from "../../../reveal-actions";
import { removePersonAction, updatePersonAction } from "../../actions";
import { ConfirmRemove, PersonForm } from "../../people-forms";
import { createPlanAction } from "../../../plans/actions";
import { PlanDetailsForm } from "../../../plans/plan-forms";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export const metadata: Metadata = { title: "Edit person · Talentz" };

export default function EditPersonPage({ params }: PageProps<"/dashboard/people/[pid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(pid)) notFound();
  const db = getDb();
  const [p, teams, plans, fairness, fairnessValues] = await Promise.all([
    getPerson(db, practitioner.orgId, pid),
    listTeams(db, practitioner.orgId),
    listPlansForPerson(db, practitioner.orgId, pid),
    listFairnessFields(db, practitioner.orgId),
    getPersonFairness(db, practitioner.orgId, pid),
  ]);
  if (!p) notFound();
  return (
    <>
      <BackLink href="/dashboard/people">People and teams</BackLink>
      <h1 className="text-3xl font-semibold">Edit {p.name}</h1>
      {p.pseudonymous && practitioner.role === "owner" ? (
        <p className="text-sm">
          <RevealName code={p.code} reveal={revealNameAction.bind(null, "person", pid)} />
        </p>
      ) : null}
      <PersonForm
        action={updatePersonAction.bind(null, pid)}
        teams={teams}
        values={{
          // In pseudonymous mode the page never has the name or email to fill in.
          name: p.pseudonymous ? "" : p.name,
          email: p.email ?? "",
          team: p.teamId ?? "",
          jobTitle: p.jobTitle ?? "",
          level: p.level ?? "",
          location: p.location ?? "",
          fairness: fairnessValues,
        }}
        fairness={fairness}
        keepBlank={p.pseudonymous}
        hideIdentity={p.pseudonymous && practitioner.role !== "owner"}
        submitLabel="Save changes"
        idPrefix="edit"
      />
      <section aria-labelledby="plans-heading" className="space-y-4">
        <h2 id="plans-heading" className="text-lg font-semibold">
          Development plans
        </h2>
        {plans.length ? (
          <ul className="space-y-1 text-sm" data-testid="person-plans">
            {plans.map((plan) => (
              <li key={plan.id}>
                <Link href={`/dashboard/plans/${plan.id}`} className={linkClass}>
                  {plan.title}
                  <span className="sr-only">
                    {" "}
                    ({plan.status === "open" ? "open" : "closed"}
                    {plan.reviewOn ? `, review ${plan.reviewOn}` : ""})
                  </span>
                </Link>{" "}
                <span className="text-muted-foreground">
                  ({plan.status === "open" ? "open" : "closed"}, {plan.goals} {plan.goals === 1 ? "goal" : "goals"})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No plans yet.</p>
        )}
        <h3 className="font-medium">Start a development plan</h3>
        <PlanDetailsForm
          action={createPlanAction.bind(null, pid)}
          values={{ title: "Development plan", reviewOn: "" }}
          submitLabel="Start plan"
          idPrefix="new-plan"
        />
        <p className="text-sm">
          Growing towards another role?{" "}
          <Link href="/dashboard/roles" className={linkClass}>
            Open the role
          </Link>{" "}
          to start a plan from what it asks for.
        </p>
      </section>
      <section aria-labelledby="remove-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="remove-heading" className="text-lg font-semibold">
          Remove from the list
        </h2>
        <p className="text-sm text-muted-foreground">
          Removing someone deletes them from the people list and from their team, with their development plans. Survey invitations sent to them are deleted later, as set under How long data is kept in Settings.{" "}
          {p.pseudonymous && practitioner.role !== "owner" ? (
            <>While pseudonymous mode is on, only an owner can download what Talentz holds about them.</>
          ) : (
            <>
              You can first{" "}
              <a
                href={`/dashboard/people/${pid}/export`}
                download
                className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                download what Talentz holds about them
              </a>{" "}
              to give to them.
            </>
          )}
        </p>
        <ConfirmRemove
          question={`Remove ${p.name} from the people list? Their details and development plans are deleted.`}
          label="Remove from the list"
          confirmLabel="Yes, remove them"
          run={removePersonAction.bind(null, pid)}
        />
      </section>
    </>
  );
}
