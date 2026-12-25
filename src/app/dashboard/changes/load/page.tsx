import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { ScrollTable } from "@/components/scroll-table";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { BUNCH_DAYS, type Load as LoadSize, loadLevel, type LoadView, type Overlap, SETTLING_DAYS } from "@/lib/changes/load";
import { sizeWord } from "@/lib/affected/validate";
import { getChangeLoad } from "@/lib/data/change-load";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Change load · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { ...options, timeZone: "UTC" });
const day = (iso: string) => format(iso, { dateStyle: "medium" });
const list = (names: string[]) => new Intl.ListFormat("en").format(names);

export default function ChangeLoadPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <BackLink href="/dashboard/changes">Change projects</BackLink>
        <h1 className="text-3xl font-semibold">Change load</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          See which groups are going through several changes at once, and where go-live dates bunch up. A change counts from its start date
          until {SETTLING_DAYS} days after go-live, while people get used to it. Sizes come from
          each change&apos;s &quot;Who is affected&quot; page. Use this to start a conversation about timing.
        </p>
        <PrintPageButton />
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Load />
      </Suspense>
    </div>
  );
}

/** With `size` (null when nobody recorded it), each change says how big it is for the group. */
function ChangeLinks({ changes }: { changes: { id: string; name: string; size?: number | null }[] }) {
  return changes.map((c, n) => (
    <span key={c.id}>
      {n ? ", " : ""}
      <Link href={`/dashboard/changes/${c.id}`} className={linkClass}>
        {c.name}
      </Link>
      {c.size === undefined ? "" : ` (${c.size === null ? "size not recorded" : sizeWord(c.size).toLowerCase()})`}
    </span>
  ));
}

const total = ({ size, partial }: LoadSize) => (size ? `${size}${partial ? "+" : ""}` : null);

const when = ({ from, to }: Overlap) => (to ? `${day(from)} to ${day(to)}` : `From ${day(from)}, past the months shown`);

async function Load() {
  const practitioner = await requirePractitioner();
  const view = await getChangeLoad(getDb(), practitioner.orgId);
  if (view.changes === 0) {
    return (
      <p className="text-sm" data-testid="no-load">
        No changes are running or coming up.{" "}
        <Link href="/dashboard/changes/new" className={linkClass}>
          Start a change project
        </Link>{" "}
        to see it here.
      </p>
    );
  }
  const overlaps = view.groups.flatMap((g) => (g.busiest ? [{ name: g.name, ...g.busiest }] : []));
  return (
    <div className="space-y-10">
      <section aria-labelledby="overlaps-heading" className="space-y-3">
        <h2 id="overlaps-heading" className="text-xl font-semibold">
          Groups with several changes at once
        </h2>
        {overlaps.length ? (
          <ul className="grid gap-4 lg:grid-cols-2" data-testid="overlaps">
            {overlaps.map((o) => (
              <li key={o.name} className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
                <h3 className="font-semibold">
                  {o.name}: {o.changes.length} changes at once
                </h3>
                <p className="text-sm">
                  {when(o)}
                  {total(o.load) ? `. Total size ${o.load.size}${o.load.partial ? " or more" : ""}` : ""}
                </p>
                <p className="text-sm text-muted-foreground">
                  <ChangeLinks changes={o.changes} />
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm" data-testid="no-overlaps">
            No group we know about has more than one change at a time in the next 12 months.
          </p>
        )}
      </section>

      <section aria-labelledby="bunches-heading" className="space-y-3">
        <h2 id="bunches-heading" className="text-xl font-semibold">
          Go-live dates close together
        </h2>
        {view.bunches.length ? (
          <ul className="space-y-4" data-testid="bunches">
            {view.bunches.map((b) => (
              <li key={b.goLives[0].id} className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
                <h3 className="font-semibold">
                  {b.goLives.length} go-lives {b.days === 0 ? "on the same day" : `within ${b.days} ${b.days === 1 ? "day" : "days"}`}
                </h3>
                <ul className="space-y-1 text-sm">
                  {b.goLives.map((g) => (
                    <li key={g.id}>
                      {day(g.on)}: <ChangeLinks changes={[g]} />
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-muted-foreground">
                  {b.sharedGroups.length ? `Affected by more than one of these: ${list(b.sharedGroups)}.` : "No group we know about is affected by more than one of these."}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm" data-testid="no-bunches">
            No upcoming go-live dates are within {BUNCH_DAYS} days of each other.
          </p>
        )}
      </section>

      {view.groups.length ? <Months view={view} /> : null}
      <Gaps view={view} />
    </div>
  );
}

const LEVEL_CLASS = ["", "bg-brass/20", "bg-brass/40"];

function Months({ view }: { view: LoadView }) {
  return (
    <section aria-labelledby="months-heading" className="space-y-3 print:break-inside-avoid">
      <h2 id="months-heading" className="text-xl font-semibold">
        Month by month
      </h2>
      <p className="text-sm text-muted-foreground">
        The big number is the most changes a group has at the same time in a month. &quot;Size&quot; adds up how big those changes are for the
        group: small is 1, medium is 2 and large is 3. A plus sign means some changes have no size recorded yet. &quot;Live&quot; marks a month
        with a go-live. Months with two changes or a size of 3 are shaded, and three changes or a size of 6 are shaded darker.
      </p>
      <ScrollTable label="Table of changes by group and month" className="relative rounded-xl border bg-card shadow-sm print:overflow-visible">
        <table className="w-full text-sm print:text-xs" data-testid="load-months">
          <caption className="sr-only">Changes at the same time, by group and month</caption>
          <thead>
            <tr className="border-b bg-secondary/60">
              <th scope="col" className="px-4 py-2 text-left font-medium">
                Group
              </th>
              {view.months.map((m) => (
                <th key={m} scope="col" className="px-2 py-2 text-center font-medium">
                  {format(m, { month: "short" })} <span className="block text-xs font-normal text-muted-foreground">{m.slice(0, 4)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.groups.map((g) => (
              <tr key={g.name} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  {g.name}
                </th>
                {g.months.map((m) => (
                  <td key={m.month} className={cn("px-2 py-2 text-center align-top tabular-nums", LEVEL_CLASS[loadLevel(m)])}>
                    <span className="font-medium">{m.count}</span>
                    {total(m.load) || m.goLives.length ? <span className="sr-only"> at once, </span> : null}
                    {total(m.load) ? (
                      <span className="block text-xs whitespace-nowrap">
                        Size {m.load.size}
                        {m.load.partial ? (
                          <>
                            <span aria-hidden="true">+</span>
                            <span className="sr-only"> or more</span>
                          </>
                        ) : null}
                      </span>
                    ) : null}
                    {total(m.load) && m.goLives.length ? <span className="sr-only">, </span> : null}
                    {m.goLives.length ? <span className="block text-xs">{m.goLives.length > 1 ? `${m.goLives.length} live` : "Live"}</span> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
    </section>
  );
}

/** What would make the picture more complete. */
function Gaps({ view }: { view: LoadView }) {
  return (
    <section aria-labelledby="gaps-heading" className="space-y-3">
      <h2 id="gaps-heading" className="text-xl font-semibold">
        Where this comes from
      </h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Groups come from each change&apos;s &quot;Who is affected&quot; page and stakeholder map, and from the groups you gave people invited to its surveys by email. Groups on
        access codes, survey answers and stakeholder names aren&apos;t used.
      </p>
      {view.withoutGroups.length ? (
        <p className="text-sm" data-testid="without-groups">
          Not in the table, because no groups are named yet: <ChangeLinks changes={view.withoutGroups} />. Record who is affected to
          include {view.withoutGroups.length === 1 ? "it" : "them"}.
        </p>
      ) : null}
      {view.withoutSize.length ? (
        <div className="space-y-2 text-sm" data-testid="without-size">
          <p>Size not recorded yet:</p>
          <ul className="list-disc space-y-1 pl-5">
            {view.withoutSize.map((c) => (
              <li key={c.id}>
                <Link href={`/dashboard/changes/${c.id}/affected`} className={linkClass}>
                  {c.name}
                </Link>
                : {list(c.groups)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {view.withoutGoLive.length ? (
        <p className="text-sm" data-testid="without-go-live">
          Counted from the start date with no end, because there is no go-live date: <ChangeLinks changes={view.withoutGoLive} />.
        </p>
      ) : null}
    </section>
  );
}
