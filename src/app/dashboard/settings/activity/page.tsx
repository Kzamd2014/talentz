import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { ScrollTable } from "@/components/scroll-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { ACTIVITY_LIMIT, ACTIVITY_WORDS, activityLog, EXPORT_LIMIT, logDay } from "@/lib/data/activity";
import { LocalTime } from "../local-time";

export const metadata: Metadata = { title: "Activity log · Talentz" };

type Props = PageProps<"/dashboard/settings/activity">;
const PATH = "/dashboard/settings/activity";
const linkClass = "font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const n = (value: number) => value.toLocaleString("en");

export default function ActivityLogPage({ searchParams }: Props) {
  return (
    <div className="space-y-6">
      <BackLink href="/dashboard/settings">Settings</BackLink>
      <h1 className="text-3xl font-semibold">Activity log</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Log searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Log({ searchParams }: Pick<Props, "searchParams">) {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") {
    return (
      <p className="text-sm" data-testid="activity-owners-only">
        Only an owner can open the full activity log. The latest changes are in Settings, Activity.
      </p>
    );
  }
  const query = await searchParams;
  const period = { from: logDay(query.from), to: logDay(query.to) };
  const { entries, total, page, pages } = await activityLog(getDb(), practitioner.orgId, period, Number(query.page));
  const address = (path: string, more: Record<string, string> = {}) => {
    const set = Object.entries({ from: period.from, to: period.to, ...more }).filter((e): e is [string, string] => Boolean(e[1]));
    return set.length ? `${path}?${new URLSearchParams(set)}` : path;
  };
  const first = (page - 1) * ACTIVITY_LIMIT + 1;
  return (
    <>
      <p className="max-w-2xl text-sm text-muted-foreground">
        What colleagues changed here, and when owners and practitioners signed in. Sign-ins are kept for a year. It never
        records who answered a survey, or when. Only owners can see this page.
      </p>
      <form action={PATH} className="flex flex-wrap items-end gap-4">
        <div className="space-y-2">
          <Label htmlFor="log-from">From</Label>
          <Input id="log-from" name="from" type="date" defaultValue={period.from ?? ""} aria-describedby="log-days" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="log-to">To</Label>
          <Input id="log-to" name="to" type="date" defaultValue={period.to ?? ""} aria-describedby="log-days" />
        </div>
        <Button type="submit" variant="outline">
          Show these days
        </Button>
        {period.from || period.to ? (
          <Link href={PATH} className={`${linkClass} py-2 text-sm`}>
            Show everything
          </Link>
        ) : null}
        <p id="log-days" className="w-full text-sm text-muted-foreground">
          Days are counted in UTC. Times below are in your own time zone.
        </p>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" data-testid="activity-count">
          {total === 0 ? (period.from && period.to && period.from > period.to ? "“From” is after “To”. Swap the two days." : "Nothing in this period.") : `${n(first)} to ${n(first + entries.length - 1)} of ${n(total)}, newest first.`}
        </p>
        {total ? (
          <Button asChild>
            {/* A plain link: the file is made, and the download noted, only when it is chosen. */}
            <a href={address(`${PATH}/export`)} download>
              Download as a spreadsheet (CSV)
            </a>
          </Button>
        ) : null}
      </div>
      {total > EXPORT_LIMIT ? <p className="text-sm">The file holds the newest {n(EXPORT_LIMIT)}. Choose fewer days for older ones.</p> : null}
      {total ? (
        <ScrollTable label="Activity log">
          <table className="w-full text-left text-sm" data-testid="activity-log">
            <caption className="sr-only">Activity log</caption>
            <thead>
              <tr className="border-b text-muted-foreground">
                {["Who", "What", "When"].map((heading) => (
                  <th key={heading} scope="col" className="py-2 pr-4 font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="min-w-52 py-2 pr-4 align-top wrap-anywhere">{e.who === practitioner.email ? "You" : e.who}</td>
                  <td className="py-2 pr-4 align-top">
                    {ACTIVITY_WORDS[e.action]}
                    {e.subject ? <span className="font-medium"> {e.subject}</span> : null}
                  </td>
                  <td className="py-2 align-top whitespace-nowrap">
                    <LocalTime iso={e.at.toISOString()} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      ) : null}
      {pages > 1 ? (
        <nav aria-label="Pages of the activity log" className="flex flex-wrap items-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={address(PATH, { page: String(page - 1) })} className={linkClass}>
              Newer
            </Link>
          ) : null}
          <span>
            Page {n(page)} of {n(pages)}
          </span>
          {page < pages ? (
            <Link href={address(PATH, { page: String(page + 1) })} className={linkClass}>
              Older
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
