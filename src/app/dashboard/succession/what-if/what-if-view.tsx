"use client";

import Link from "next/link";
import { useState } from "react";
import { selectClass } from "@/components/form-field";
import { Label } from "@/components/ui/label";
import { READINESS_LABELS } from "@/lib/succession/readiness";
import { type Cover, effectSentence, peopleInPlan, type PlanRole, thinCover, type WhatIf, whatIf, whatIfSummary } from "@/lib/succession/what-if";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Works out what-ifs in the browser: the choice never leaves the page. Role
 * links don't prefetch, because which ones appear depends on the choice.
 */
export function WhatIfView({ roles }: { roles: PlanRole[] }) {
  const [personId, setPersonId] = useState("");
  const [toRoleId, setToRoleId] = useState("");
  const people = peopleInPlan(roles);
  const result = personId ? whatIf(roles, personId, toRoleId || null) : null;
  return (
    <div className="space-y-8">
      <section aria-labelledby="choose-heading" className="space-y-4">
        <h2 id="choose-heading" className="text-xl font-semibold">
          Choose a what-if
        </h2>
        {people.length ? (
          <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="what-if-person">Person</Label>
              <select
                id="what-if-person"
                value={personId}
                autoComplete="off"
                aria-describedby="what-if-person-hint"
                onChange={(e) => {
                  setPersonId(e.target.value);
                  setToRoleId("");
                }}
                className={selectClass}
              >
                <option value="">Choose someone</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.team ? `${p.label} (${p.team})` : p.label}
                  </option>
                ))}
              </select>
              <p id="what-if-person-hint" className="text-sm text-muted-foreground">
                Only people who hold a key role or are named for one.
              </p>
            </div>
            {personId ? (
              <div className="space-y-1.5">
                <Label htmlFor="what-if-move">What happens</Label>
                <select id="what-if-move" value={toRoleId} autoComplete="off" onChange={(e) => setToRoleId(e.target.value)} className={selectClass}>
                  <option value="">They leave, or move outside the plan</option>
                  {roles
                    .filter((r) => r.holder?.id !== personId)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        They move into {r.title}
                      </option>
                    ))}
                </select>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-sm">Your key roles have no holders or successors yet, so there is no one to choose.</p>
        )}
        <p role="status" className="max-w-2xl font-medium" data-testid="what-if-summary">
          {result ? whatIfSummary(result) : ""}
        </p>
      </section>
      {result ? <Result result={result} /> : null}
      <ThinCover roles={roles} />
    </div>
  );
}

function Result({ result }: { result: WhatIf }) {
  const rows = [
    { label: "Open roles", before: result.before.open, after: result.after.open },
    { label: "Roles with no one ready now", before: result.before.noReadyNow, after: result.after.noReadyNow },
    { label: "Roles with no successor named", before: result.before.noSuccessor, after: result.after.noSuccessor },
  ];
  return (
    <section aria-labelledby="result-heading" className="space-y-4" data-testid="what-if-result">
      <h2 id="result-heading" className="text-xl font-semibold">
        What the plan would show
      </h2>
      <div className="max-w-2xl overflow-x-auto rounded-lg border">
        <table className="w-full text-sm" data-testid="what-if-totals">
          <caption className="sr-only">Cover across all key roles, today and in this what-if</caption>
          <thead className="bg-muted/50 text-left">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">All key roles</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Today</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">What-if</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row" className="px-4 py-2 text-left font-normal">{r.label}</th>
                <td className="px-4 py-2 text-right tabular-nums">{r.before}</td>
                <td className={`px-4 py-2 text-right tabular-nums ${r.after !== r.before ? "font-semibold" : ""}`}>{r.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-4" data-testid="what-if-roles">
        {result.effects.map((e) => (
          <li key={e.id} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                <Link href={`/dashboard/succession/${e.id}`} prefetch={false} className={linkClass}>
                  {e.title}
                </Link>
              </h3>
              <span className="text-sm text-muted-foreground">{e.team ?? "No team"}</span>
            </div>
            <p className="text-sm">{effectSentence(e)}</p>
            <p className="text-sm text-muted-foreground">
              Ready now: {e.before.readyNow} today, {e.after.readyNow} in this what-if. Ready later: {e.before.readyLater} today, {e.after.readyLater} in
              this what-if.
            </p>
            {e.cover.length ? (
              <div className="space-y-1 text-sm">
                <p className="font-medium">Successors still named</p>
                <ul className="list-disc space-y-1 pl-5">
                  {e.cover.map((c) => (
                    <li key={c.personId}>
                      {c.label}: {READINESS_LABELS[c.readiness].toLowerCase()}
                      {knockOn(c)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {result.stillNamedFor.length ? (
        <p className="max-w-2xl text-sm" data-testid="what-if-still-named">
          {result.person.label} would still be named as a successor for {result.stillNamedFor.join(", ")}. This what-if keeps those as they are.
        </p>
      ) : null}
    </section>
  );
}

function knockOn(c: Cover) {
  const parts = [
    c.holds.length ? `holds ${c.holds.join(", ")}, which would open if they stepped in` : null,
    c.alsoNamedFor.length ? `also named for ${c.alsoNamedFor.join(", ")}` : null,
  ].filter(Boolean);
  return parts.length ? ` (${parts.join("; ")})` : "";
}

function ThinCover({ roles }: { roles: PlanRole[] }) {
  const thin = thinCover(roles);
  const roleList = (list: { id: string; title: string }[]) => (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {list.map((r) => (
        <li key={r.id}>
          <Link href={`/dashboard/succession/${r.id}`} prefetch={false} className={linkClass}>
            {r.title}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-labelledby="thin-heading" className="space-y-4" data-testid="thin-cover">
      <h2 id="thin-heading" className="text-xl font-semibold">
        Where cover is thin today
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Named for more than one role" empty="No one is named for more than one role." show={thin.severalRoles.length > 0}>
          <ul className="space-y-2 text-sm">
            {thin.severalRoles.map((p) => (
              <li key={p.id}>
                <span className="font-medium">{p.label}</span>: {p.roles.map((r) => `${r.title} (${READINESS_LABELS[r.readiness].toLowerCase()})`).join(", ")}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Only one person ready now" empty="No role depends on a single ready-now person." show={thin.oneReadyNow.length > 0}>
          <ul className="space-y-2 text-sm">
            {thin.oneReadyNow.map((r) => (
              <li key={r.id}>
                <Link href={`/dashboard/succession/${r.id}`} prefetch={false} className={linkClass}>
                  {r.title}
                </Link>
                : {r.person}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Successors named, but none ready now" empty="None." show={thin.onlyLater.length > 0}>
          {roleList(thin.onlyLater)}
        </Card>
        <Card title="No successor named" empty="Every key role has at least one successor." show={thin.noSuccessor.length > 0}>
          {roleList(thin.noSuccessor)}
        </Card>
      </div>
    </section>
  );
}

function Card({ title, empty, show, children }: { title: string; empty: string; show: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
      <h3 className="font-semibold">{title}</h3>
      {show ? children : <p className="text-sm text-muted-foreground">{empty}</p>}
    </div>
  );
}
