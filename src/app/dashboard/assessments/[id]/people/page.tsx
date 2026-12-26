import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment, isAcceptingAnswers } from "@/lib/data/assessments";
import { getCodeCounts } from "@/lib/data/access-codes";
import { getInviteCounts, groupsTooSmall, listInvites } from "@/lib/data/invites";
import { codeEntryUrl } from "@/lib/invites/code";
import { CodesPanel } from "./codes-panel";
import { ChannelPanel } from "./channel-panel";
import { getChannelSettings } from "@/lib/data/channels";
import { get360, listPendingSuggestions } from "@/lib/data/feedback";
import { RATER_GROUP_LABELS, RATER_GROUPS, raterGroupLabel } from "@/lib/feedback/groups";
import { SubjectLinkButtons, SuggestionList } from "./feedback-panel";
import { isDemo } from "@/lib/demo";
import { isUuid } from "@/lib/ids";
import { pageOf, type Query } from "@/lib/paging";
import { inviteChoices } from "@/lib/data/invite-people";
import { AddPeopleForm } from "./add-people-form";
import { FromListForm } from "./from-list-form";
import { RemoveButton } from "./remove-button";
import { ONGOING_LINK_DAYS } from "@/lib/survey/ongoing";
import { SendPanel } from "./send-panel";
import { ListFinder, ListPages, ListRange } from "@/components/list-finder";
import { PageSkeleton } from "@/components/page-skeleton";

/** Invited people on a page. */
const PAGE = 100;

export const metadata: Metadata = { title: "People and links · Talentz" };

export default function PeoplePage({ params, searchParams }: PageProps<"/dashboard/assessments/[id]/people">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <People params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function People({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const a = await getAssessment(db, practitioner.orgId, id);
  if (!a) notFound();
  const invites = (await listInvites(db, practitioner.orgId, id))!;
  const counts = (await getInviteCounts(db, practitioner.orgId, id))!;
  const unsent = invites.filter((i) => !i.sent).length;
  const next = a.status === "draft" ? "Next: open it for answers, then send the links" : unsent > 0 ? "Next: send their links" : undefined;
  const list = pageOf(invites, await searchParams, PAGE, (i) => [i.email, i.group && a.kind === "feedback_360" ? raterGroupLabel(i.group) : i.group, i.sent ? "Sent" : "Not sent yet"]);
  const at = { list, path: `/dashboard/assessments/${id}/people` };
  const feedback = a.kind === "feedback_360" ? await get360(db, practitioner.orgId, id) : null;
  // In a draft only (see groupsTooSmall), while there is still time to merge them. A 360's small groups are combined, and an ongoing survey has none.
  const tooSmall = feedback || a.ongoing || a.status !== "draft" ? [] : await groupsTooSmall(db, practitioner.orgId, id);
  const suggestions = feedback && a.status !== "closed" ? await listPendingSuggestions(db, practitioner.orgId, id) : [];
  const choices = feedback || a.ongoing || a.status === "closed" ? null : await inviteChoices(db, practitioner.orgId);
  // Access codes are for team surveys only: a 360's raters are chosen by name.
  const codeCounts = feedback || a.ongoing ? null : await getCodeCounts(db, practitioner.orgId, id);
  // Team channel reminders: team surveys only, once an owner has set up a team channel, never in the demo.
  const channel = feedback || a.ongoing || isDemo() ? null : await getChannelSettings(db, practitioner.orgId);
  // The demo can't post anywhere, but shows the messages a team channel would get.
  const channelService = isDemo() && !feedback && !a.ongoing ? "Slack" : channel?.kind && channel.team ? (channel.kind === "slack" ? "Slack" : "Teams") : null;

  return (
    <div className="space-y-10">
      <section aria-labelledby="send-heading" className="space-y-4">
        <h1 id="send-heading" tabIndex={-1} className="text-3xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {feedback ? "Raters and links" : "People and links"}: {a.name}
        </h1>
        {feedback ? (
          <div className="max-w-2xl space-y-2 text-sm" data-testid="feedback-intro">
            <p>
              360 feedback for <strong>{feedback.person.label}</strong>. Raters answer anonymously on a private link. Each
              group&apos;s results show only when 5 or more people in it answer; smaller groups are combined into
              &quot;Other raters&quot;, and the manager&apos;s answers only ever count in the overall view. The report needs 5 or
              more raters in total.
            </p>
            <ul className="flex flex-wrap gap-2" aria-label="Raters by group" data-testid="rater-group-counts">
              {RATER_GROUPS.map((g) => (
                <li key={g} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">
                  {RATER_GROUP_LABELS[g]}: {feedback.groups[g]}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <SendPanel
          assessmentId={id}
          accepting={isAcceptingAnswers(a)}
          status={a.status}
          invited={a.invitesDeletedAt ? counts.invited : invites.length}
          unsent={unsent}
          sent={counts.sent}
          responses={counts.responses}
          demo={isDemo()}
          ongoing={a.ongoing}
        />
      </section>

      {channelService && a.status !== "closed" ? (
        <section aria-labelledby="channel-heading" className="space-y-3">
          <h2 id="channel-heading" className="text-xl font-semibold">
            Team channel
          </h2>
          <ChannelPanel assessmentId={id} on={a.channelReminders} service={channelService} demo={isDemo()} />
        </section>
      ) : null}

      {feedback && a.status !== "closed" ? (
        <section aria-labelledby="subject-heading" className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
          <h2 id="subject-heading" className="text-xl font-semibold">
            {feedback.person.label}&apos;s own page
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            On their own page, the person can suggest raters for you to approve and rate themselves. They never see who
            was invited or who answered.{" "}
            {feedback.linkSentAt
              ? `A link was last made on ${feedback.linkSentAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}.`
              : "No link has been made yet."}
          </p>
          <SubjectLinkButtons assessmentId={id} demo={isDemo()} />
          <SuggestionList assessmentId={id} label={feedback.person.label} suggestions={suggestions} />
        </section>
      ) : null}

      {a.status !== "closed" ? (
        <section aria-labelledby="add-heading" className="space-y-4">
          <h2 id="add-heading" className="text-xl font-semibold">
            {feedback ? "Add raters" : "Add people"}
          </h2>
          {choices ? <FromListForm assessmentId={id} total={choices.total} teams={choices.teams} next={next} /> : null}
          {choices ? <h3 className="pt-2 font-medium">Paste or upload addresses</h3> : null}
          <AddPeopleForm assessmentId={id} raters={Boolean(feedback)} groups={!a.ongoing} next={next} />
        </section>
      ) : null}

      {codeCounts && (a.status !== "closed" || codeCounts.codes > 0) ? (
        <section aria-labelledby="codes-heading" className="space-y-4">
          <h2 id="codes-heading" className="text-xl font-semibold">
            Access codes
          </h2>
          <CodesPanel
            assessmentId={id}
            codes={codeCounts.codes}
            used={codeCounts.used}
            entryUrl={codeEntryUrl().replace(/^https?:\/\//, "")}
            canAdd={a.status !== "closed" && !a.invitesDeletedAt}
          />
        </section>
      ) : null}

      <section aria-labelledby="invited-heading" className="space-y-3">
        <h2 id="invited-heading" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Invited ({(a.invitesDeletedAt ? counts.invited : invites.length).toLocaleString("en")})
        </h2>
        <p className="text-sm text-muted-foreground">
          {a.ongoing
            ? `This list never shows who has answered. People leave it ${ONGOING_LINK_DAYS} days after their link is sent, whether or not they answered, and their address is deleted.`
            : "This list never shows who has answered. Groups are used to break down results, and only for groups with at least 5 responses."}
        </p>
        {tooSmall.length ? (
          <p className="max-w-2xl rounded-lg border border-l-4 border-l-brass bg-card p-4 text-sm" data-testid="groups-too-small">
            <span className="font-medium">Too few people for their own results:</span>{" "}
            {tooSmall.slice(0, 10).map((g) => `${g.name} (${g.people})`).join(", ")}
            {tooSmall.length > 10 ? ` and ${tooSmall.length - 10} more` : ""}. Everyone still counts in the overall results. To
            see a group&apos;s results, at least 5 of its people have to answer, so add people to it or use a wider group.
          </p>
        ) : null}
        {a.invitesDeletedAt ? (
          <p className="text-sm" data-testid="invites-deleted">
            Email addresses and private links were deleted on{" "}
            {a.invitesDeletedAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}, as set under How
            long data is kept in Settings. The response count is kept.
          </p>
        ) : invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody yet.{a.name.endsWith("(sample)") && counts.responses > 0 ? " The sample answers were added without links." : ""}</p>
        ) : (
          <>
          <ListFinder {...at} label="Find people" hint={a.ongoing ? "Search by email, or “not sent” for people without a link." : "Search by email or group, or “not sent” for people without a link."} />
          <ListRange list={list} />
          <ScrollTable label="Table of people invited" className="rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">People invited to this assessment</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Email</th>
                  {a.ongoing ? null : <th scope="col" className="px-4 py-2 font-medium">Group</th>}
                  <th scope="col" className="px-4 py-2 font-medium">Link</th>
                  <th scope="col" className="px-4 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.rows.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2">{i.email}</td>
                    {a.ongoing ? null : <td className="px-4 py-2">
                      {i.group ? (feedback ? raterGroupLabel(i.group) : i.group) : <span className="text-muted-foreground">None</span>}
                    </td>}
                    <td className="px-4 py-2">{i.sent ? "Sent" : "Not sent yet"}</td>
                    <td className="px-4 py-2 text-right">
                      {!i.sent ? <RemoveButton assessmentId={id} inviteId={i.id} email={i.email} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          <ListPages {...at} label="Pages of invited people" />
          </>
        )}
      </section>
    </div>
  );
}
