import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { DirectoryNotice } from "@/components/directory/directory-notice";
import { FocusOnMount } from "@/components/focus-on-mount";
import { ListFinder, ListPages, ListRange } from "@/components/list-finder";
import { OnThisPage } from "@/components/on-this-page";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listFairnessFields } from "@/lib/data/fairness-fields";
import { listManagers, listPeople, listTeams } from "@/lib/data/people";
import { RevealName } from "@/components/reveal-name";
import { pageOf, type Query } from "@/lib/paging";
import { isPseudonymous } from "@/lib/data/pseudonyms";
import { revealNameAction } from "../reveal-actions";
import { addPersonAction, createTeamAction } from "./actions";
import { PastePeopleForm, PersonForm, TeamForm } from "./people-forms";

export const metadata: Metadata = { title: "People and teams · Talentz" };

/** People on a page. */
const PAGE = 100;
/** With more teams than this, the people are a long way down. */
const MANY_TEAMS = 10;
const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const DONE = {
  "team-saved": "Team saved.",
  "team-removed": "Team deleted. Its people are still on the list, with no team.",
  "person-saved": "Changes saved.",
  "person-removed": "Removed from the list.",
} as const;

export default function PeoplePage({ searchParams }: PageProps<"/dashboard/people">) {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 id="people-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
          People and teams
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground" data-testid="people-privacy">
          This list is for development plans and for managers&apos; view of their teams. It is separate from surveys:
          adding someone here doesn&apos;t invite them to anything, and survey answers are never linked to anyone on it. When you
          run a survey, you can add a team to it from here instead of typing addresses again.
        </p>
      </header>
      <Suspense fallback={null}>
        <DirectoryNotice />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <People searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function People({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { done } = query;
  const doneMessage = typeof done === "string" && done in DONE ? DONE[done as keyof typeof DONE] : "";
  const practitioner = await requirePractitioner();
  const db = getDb();
  const [teams, people, managers, hidden, fairness] = await Promise.all([
    listTeams(db, practitioner.orgId),
    listPeople(db, practitioner.orgId),
    listManagers(db, practitioner.orgId),
    isPseudonymous(db, practitioner.orgId),
    listFairnessFields(db, practitioner.orgId),
  ]);
  // Only what the table shows: with codes on, a search never finds someone by name or email.
  const list = pageOf(people, query, PAGE, (p) => [p.name, hidden ? null : p.email, p.teamName, p.jobTitle]);
  const at = { list, path: "/dashboard/people" };
  const owner = practitioner.role === "owner";
  const managerEmail = new Map(managers.map((m) => [m.id, m.email]));

  return (
    <div className="space-y-10">
      {doneMessage ? (
        <>
          <p id="people-done" tabIndex={-1} className="text-sm font-medium outline-none" data-testid="people-done">
            {doneMessage}
          </p>
          <FocusOnMount id="people-done" />
        </>
      ) : null}

      {teams.length > MANY_TEAMS ? (
        <OnThisPage
          sections={[
            { id: "teams-heading", label: `Teams (${teams.length.toLocaleString("en")})` },
            { id: "list-heading", label: `People (${people.length.toLocaleString("en")})` },
          ]}
        />
      ) : null}

      <section aria-labelledby="teams-heading" className="space-y-4">
        <h2 id="teams-heading" className="text-2xl font-semibold">
          Teams
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          A team lists the survey groups that belong to it, so a manager can later see their team&apos;s results.
          Results are only ever shown for 5 or more people.
        </p>
        {teams.length ? (
          <ScrollTable label="Table of teams">
            <table className="w-full text-left text-sm" data-testid="team-table">
              <caption className="sr-only">Teams</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="py-2 pr-4 font-medium">Team</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Survey groups</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Managers</th>
                  <th scope="col" className="py-2 pr-4 font-medium">People</th>
                  <th scope="col" className="py-2 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {teams.map((t) => (
                  <tr key={t.id} className="border-b align-top">
                    <th scope="row" className="py-2 pr-4 font-medium">{t.name}</th>
                    <td className="py-2 pr-4">{t.groupTags.length ? t.groupTags.join(", ") : <span className="text-muted-foreground">None yet</span>}</td>
                    <td className="min-w-52 py-2 pr-4 wrap-anywhere">
                      {t.managerIds.length ? t.managerIds.map((id) => managerEmail.get(id)).filter(Boolean).join(", ") : <span className="text-muted-foreground">None</span>}
                    </td>
                    <td className="py-2 pr-4">{t.people}</td>
                    <td className="py-2">
                      <Link href={`/dashboard/people/teams/${t.id}/edit`} className={linkClass}>
                        Edit<span className="sr-only"> {t.name}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        ) : (
          <p className="text-sm" data-testid="no-teams">No teams yet.</p>
        )}
        <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="text-lg font-semibold">Add a team</h3>
          <TeamForm action={createTeamAction} submitLabel="Add team" idPrefix="team" />
        </div>
      </section>

      <section aria-labelledby="list-heading" className="space-y-4">
        <h2 id="list-heading" className="text-2xl font-semibold">
          People
        </h2>
        {hidden ? (
          <p className="max-w-2xl text-sm text-muted-foreground" data-testid="people-pseudonymous">
            Pseudonymous mode is on: everyone shows as a code, and work emails are hidden.
            {owner ? " As an owner, you can reveal one name at a time." : " Only an owner can reveal a name."}
          </p>
        ) : null}
        <ListFinder {...at} label="Find people" hint={hidden ? "Search by code, team or job title." : "Search by name, work email, team or job title."} />
        <ListRange list={list} />
        {people.length ? (
          <ScrollTable label="Table of people">
            <table className="w-full text-left text-sm" data-testid="people-table">
              <caption className="sr-only">People ({people.length.toLocaleString("en")})</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="py-2 pr-4 font-medium">{hidden ? "Code" : "Name"}</th>
                  {hidden ? (
                    owner ? <th scope="col" className="py-2 pr-4 font-medium">Name</th> : null
                  ) : (
                    <th scope="col" className="py-2 pr-4 font-medium">Work email</th>
                  )}
                  <th scope="col" className="py-2 pr-4 font-medium">Team</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Job title</th>
                  <th scope="col" className="py-2 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((p) => (
                  <tr key={p.id} className="border-b align-top">
                    <th scope="row" className="py-2 pr-4 font-medium">{p.name}</th>
                    {hidden ? (
                      owner ? (
                        <td className="py-2 pr-4">
                          <RevealName code={p.code} reveal={revealNameAction.bind(null, "person", p.id)} />
                        </td>
                      ) : null
                    ) : (
                      <td className="min-w-52 py-2 pr-4 wrap-anywhere">{p.email}</td>
                    )}
                    <td className="py-2 pr-4">{p.teamName ?? <span className="text-muted-foreground">No team</span>}</td>
                    <td className="py-2 pr-4">{p.jobTitle ?? ""}</td>
                    <td className="py-2">
                      <Link href={`/dashboard/people/${p.id}/edit`} className={linkClass}>
                        Edit<span className="sr-only"> {p.name}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        ) : (
          <p className="text-sm" data-testid="no-people">No one on the list yet.</p>
        )}
        <ListPages {...at} label="Pages of people" />
        <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="text-lg font-semibold">Add a person</h3>
          <PersonForm action={addPersonAction} teams={teams} fairness={fairness} submitLabel="Add person" idPrefix="person" />
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="text-lg font-semibold">Add many people</h3>
          <p className="text-sm">
            Have an export from your HR system?{" "}
            <Link href="/dashboard/people/import" className={linkClass} data-testid="import-link">
              Import a CSV file
            </Link>{" "}
            to match its columns, see what would change and confirm before anything is saved.
          </p>
          <PastePeopleForm />
        </div>
      </section>
    </div>
  );
}
