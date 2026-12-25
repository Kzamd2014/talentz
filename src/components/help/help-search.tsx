"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type SearchEntry, searchGuides } from "@/lib/help/search";

/**
 * The search box on the Help page. Results replace the list of guides
 * (`children`) while there is something in the box. Searching happens in the
 * browser: nothing typed here is sent anywhere.
 */
export function HelpSearch({ entries, children }: { entries: SearchEntry[]; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");

  // Pick up anything typed before the page was ready.
  useEffect(() => {
    if (input.current?.value) setQuery(input.current.value);
  }, []);

  const searching = query.trim() !== "";
  const results = searching ? searchGuides(entries, query) : [];

  return (
    <div className="space-y-8">
      <form role="search" onSubmit={(e) => e.preventDefault()} className="max-w-xl space-y-2">
        <Label htmlFor="help-search">Search the guides</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={input}
            id="help-search"
            type="search"
            autoComplete="off"
            placeholder="For example: send a reminder"
            onChange={(e) => setQuery(e.target.value)}
            className="h-12 bg-card pl-11 text-base"
          />
        </div>
      </form>
      <p role="status" className={searching ? "text-sm text-muted-foreground" : "sr-only"} data-testid="help-search-status">
        {!searching
          ? ""
          : results.length
            ? `${results.length} ${results.length === 1 ? "guide" : "guides"} for “${query.trim()}”`
            : `No guide mentions “${query.trim()}”. Try fewer or different words, or clear the box to see every guide.`}
      </p>
      {results.length ? (
        <ul aria-label="Search results" className="max-w-3xl space-y-3" data-testid="help-results">
          {results.map((r) => (
            <li key={r.slug} className="rounded-xl border bg-card p-4 shadow-sm">
              <Link href={`/help/${r.slug}`} className="rounded-sm font-semibold text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {r.title}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">{r.summary}</p>
              {r.part ? (
                <p className="mt-2 text-sm">
                  Go straight to{" "}
                  <Link href={`/help/${r.slug}#${r.part.id}`} className="rounded-sm underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    {r.part.heading}
                    <span className="sr-only"> in {r.title}</span>
                  </Link>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div hidden={searching}>{children}</div>
    </div>
  );
}
