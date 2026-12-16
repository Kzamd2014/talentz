import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment, isAcceptingAnswers } from "@/lib/data/assessments";
import { getInviteCounts, listInvites } from "@/lib/data/invites";
import { isDemo } from "@/lib/demo";
import { isUuid } from "@/lib/ids";
import { AddPeopleForm } from "./add-people-form";
import { RemoveButton } from "./remove-button";
import { SendPanel } from "./send-panel";
import { PageSkeleton } from "@/components/page-skeleton";

export const metadata: Metadata = { title: "People and links · Talentz" };

export default function PeoplePage({ params }: PageProps<"/dashboard/assessments/[id]/people">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <People params={params} />
    </Suspense>
  );
}

async function People({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const a = await getAssessment(db, practitioner.orgId, id);
  if (!a) notFound();
  const invites = (await listInvites(db, practitioner.orgId, id))!;
  const counts = (await getInviteCounts(db, practitioner.orgId, id))!;
  const unsent = invites.filter((i) => !i.sent).length;

  return (
    <div className="space-y-10">
      <section aria-labelledby="send-heading" className="space-y-4">
        <h1 id="send-heading" className="text-3xl font-semibold">
          People and links
        </h1>
        <SendPanel
          assessmentId={id}
          accepting={isAcceptingAnswers(a)}
          status={a.status}
          invited={a.invitesDeletedAt ? counts.invited : invites.length}
          unsent={unsent}
          sent={counts.sent}
          responses={counts.responses}
          demo={isDemo()}
        />
      </section>

      {a.status !== "closed" ? (
        <section aria-labelledby="add-heading" className="space-y-4">
          <h2 id="add-heading" className="text-xl font-semibold">
            Add people
          </h2>
          <AddPeopleForm assessmentId={id} />
        </section>
      ) : null}

      <section aria-labelledby="list-heading" className="space-y-3">
        <h2 id="list-heading" className="text-xl font-semibold">
          Invited ({a.invitesDeletedAt ? counts.invited : invites.length})
        </h2>
        <p className="text-sm text-muted-foreground">
          This list never shows who has answered. Groups are used to break down results, and only for groups with at
          least 5 responses.
        </p>
        {a.invitesDeletedAt ? (
          <p className="text-sm" data-testid="invites-deleted">
            Email addresses and private links were deleted on{" "}
            {a.invitesDeletedAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}, as set under How
            long data is kept in Settings. The response count is kept.
          </p>
        ) : invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody yet.{a.name.endsWith("(sample)") && counts.responses > 0 ? " The sample answers were added without links." : ""}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">People invited to this assessment</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Email</th>
                  <th scope="col" className="px-4 py-2 font-medium">Group</th>
                  <th scope="col" className="px-4 py-2 font-medium">Link</th>
                  <th scope="col" className="px-4 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2">{i.email}</td>
                    <td className="px-4 py-2">{i.group ?? <span className="text-muted-foreground">None</span>}</td>
                    <td className="px-4 py-2">{i.sent ? "Sent" : "Not sent yet"}</td>
                    <td className="px-4 py-2 text-right">
                      {!i.sent ? <RemoveButton assessmentId={id} inviteId={i.id} email={i.email} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
