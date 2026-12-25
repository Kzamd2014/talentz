import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getTalkGuide } from "@/lib/data/talk-guide";
import { getTeamAction, TEAM_ACTION_TITLE } from "@/lib/data/team-actions";
import { isUuid } from "@/lib/ids";
import { mediumDay } from "@/lib/plan/progress";
import { AgreeForm } from "./agree-form";

export const metadata: Metadata = { title: "Team talk guide · Talentz" };

export default function TalkGuidePage({ params }: PageProps<"/manager/results/[id]/guide/[teamId]">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <Guide params={params} />
      </Suspense>
    </div>
  );
}

async function Guide({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  const { id, teamId } = await params;
  const manager = await requireManager();
  if (!isUuid(id) || !isUuid(teamId)) notFound();
  // The manager's own teams only, and only figures they are already shown.
  const found = await getTalkGuide(getDb(), manager.orgId, manager.userId, id, teamId);
  if (!found) notFound();
  const { survey, team, guide } = found;
  const agreed = await getTeamAction(getDb(), manager.orgId, manager.userId, id, teamId);

  return (
    <>
      <BackLink href={`/manager/results/${id}`}>{survey}</BackLink>
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">Talk guide for {team}</h1>
          <PrintPageButton label="Print or save as PDF" />
        </div>
        <p className="text-sm text-muted-foreground">
          From {survey}.{" "}
          <span className="print:hidden">For a team meeting of about 30 minutes. It holds no scores or comments, so it is safe to take into the room.</span>
        </p>
      </header>

      <Part id="say" title="Three things to say">
        <ol className="list-decimal space-y-2 pl-5" data-testid="guide-say">
          {guide.say.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </Part>

      <Part id="ask" title="Three questions to ask">
        <ol className="list-decimal space-y-2 pl-5" data-testid="guide-ask">
          {guide.ask.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">
          Let people answer before you do. Don&apos;t ask who said what, or guess. If someone wants to talk in private, make time for it.
        </p>
      </Part>

      <Part id="agree" title="One action to agree">
        <p>Pick one thing you can start within a month. One that gets done is worth more than five that don&apos;t.</p>
        <p className="print:hidden">Save it here after the meeting so you can keep track of it. The printed guide has space to write it down.</p>
        {guide.ideas.length ? (
          <>
            <h3 className="font-sans text-base font-medium">Ideas for “{guide.focus}”</h3>
            <ul className="list-disc space-y-1 pl-5" data-testid="guide-ideas">
              {guide.ideas.map((idea) => (
                <li key={idea}>{idea}</li>
              ))}
            </ul>
          </>
        ) : null}
        <AgreeForm surveyId={id} teamId={teamId} maxLength={TEAM_ACTION_TITLE} saved={agreed && { id: agreed.id, title: agreed.title, dueOn: agreed.dueOn }} />
        <dl className="hidden space-y-6 pt-3 print:block">
          {[
            ["What we will do", agreed?.title],
            ["Who will lead it", null],
            ["When we will check back", agreed?.dueOn ? mediumDay(agreed.dueOn) : null],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm font-medium">{label}</dt>
              <dd className="min-h-8 border-b border-foreground pt-1">{value}</dd>
            </div>
          ))}
        </dl>
      </Part>
    </>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm break-inside-avoid print:border-0 print:p-0 print:shadow-none">
      <h2 id={`${id}-heading`} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
