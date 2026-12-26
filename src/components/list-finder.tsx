import Form from "next/form";
import Link from "next/link";
import { useId } from "react";
import { FocusOnMount } from "@/components/focus-on-mount";
import { FindField, TeamSelect } from "@/components/list-fields";
import { Button } from "@/components/ui/button";
import { type Paged, pageAddress } from "@/lib/paging";

const linkClass = "inline-block py-1 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const n = (x: number) => x.toLocaleString("en");

type Where = {
  /** The page's path, and what else its address holds (a team, a view). */
  path: string;
  keep?: Record<string, string | null | undefined>;
};

/** A search box over a list too long for one page. Shows nothing for a short list. */
export function ListFinder({ list, path, keep = {}, label, hint }: Where & { list: Paged<unknown>; label: string; hint?: string }) {
  if (list.total <= list.size && !list.find) return null;
  const { find } = list;
  return (
    <div className="print:hidden">
      <Form action={path} scroll={false} role="search" className="flex flex-wrap items-end gap-3">
        {Object.entries(keep).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null))}
        <FindField key={find} label={label} hint={hint} find={find} />
        <Button type="submit" variant="outline">
          Search
        </Button>
        {find ? (
          <Link href={pageAddress(path, { ...keep, page: "1" })} scroll={false} className={`${linkClass} text-sm`}>
            Clear search
          </Link>
        ) : null}
      </Form>
    </div>
  );
}

/** Which rows are showing. After a search or a new page, focus comes here, so it is read out just before the list. */
export function ListRange({ list, noun = "people" }: { list: Paged<unknown>; noun?: string }) {
  const id = useId();
  if (list.total <= list.size && !list.find) return null;
  const from = (list.page - 1) * list.size + 1;
  return (
    <>
    <p id={id} tabIndex={-1} className="text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" data-testid="list-range">
      {list.matches
        ? `Showing ${n(from)} to ${n(from + list.rows.length - 1)} of ${n(list.matches)} ${noun}`
        : `No ${noun} found`}
      {list.find ? ` for “${list.find}”` : ""}.
    </p>
    {list.asked ? <FocusOnMount key={`${list.find} ${list.page}`} id={id} /> : null}
    </>
  );
}

/** Links to the pages before and after. */
export function ListPages({ list, path, keep = {}, label }: Where & { list: Paged<unknown>; label: string }) {
  const { page, pages, find } = list;
  if (pages < 2) return null;
  const to = (p: number) => pageAddress(path, { ...keep, find, page: String(p) });
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-4 text-sm print:hidden">
      {page > 1 ? (
        <Link href={to(page - 1)} scroll={false} className={linkClass}>
          Previous page
        </Link>
      ) : null}
      <span>
        Page {n(page)} of {n(pages)}
      </span>
      {page < pages ? (
        <Link href={to(page + 1)} scroll={false} className={linkClass}>
          Next page
        </Link>
      ) : null}
    </nav>
  );
}

/** More teams than this and a row of links becomes a menu. */
const TEAM_LINKS = 30;

/** Show one team or all of them: links, or a menu when there are many. */
export function TeamFilter({ teams, chosen, path, keep = {} }: Where & { teams: { id: string; name: string }[]; chosen: string | null }) {
  if (teams.length < 2) return null;
  if (teams.length > TEAM_LINKS) {
    return (
      <Form action={path} scroll={false} className="flex flex-wrap items-end gap-3 print:hidden">
        {Object.entries(keep).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null))}
        <TeamSelect key={chosen ?? ""} teams={teams.map(({ id, name }) => ({ id, name }))} chosen={chosen} />
        <Button type="submit" variant="outline">
          Show team
        </Button>
      </Form>
    );
  }
  const current = "aria-[current=page]:font-semibold aria-[current=page]:no-underline";
  return (
    <nav aria-label="Teams" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {[{ id: null, name: "All teams" }, ...teams].map((t) => (
        <Link key={t.id ?? "all"} href={pageAddress(path, { ...keep, team: t.id })} className={`${linkClass} ${current}`} aria-current={chosen === t.id ? "page" : undefined}>
          {t.name}
        </Link>
      ))}
    </nav>
  );
}
