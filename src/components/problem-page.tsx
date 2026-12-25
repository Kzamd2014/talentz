"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CenteredCard } from "@/components/centered-card";
import { Button } from "@/components/ui/button";

const NOT_FOUND = "We can't find that page";
const NOT_FOUND_TEXT = "This page could not be found. It may have been deleted, or the address may be missing a part.";
const FAILED = "Something went wrong";
const FAILED_TEXT = "This page didn't load. It may be a lost connection, or a problem on our side. Try again in a moment.";

/** A page that doesn't exist, inside the dashboard or the manager view, so the menu stays in reach. */
export function NotFoundSection({ homeHref, homeLabel }: { homeHref: string; homeLabel: string }) {
  return (
    <Section title={NOT_FOUND} text={NOT_FOUND_TEXT}>
      <Button asChild>
        <Link href={homeHref}>{homeLabel}</Link>
      </Button>
    </Section>
  );
}

/** A page that failed, inside the dashboard or the manager view. */
export function FailedSection({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Section title={FAILED} text={FAILED_TEXT} alert>
      <Button onClick={() => retry()}>Try again</Button>
    </Section>
  );
}

/** A page that failed outside the dashboard, such as a survey or the sign-in page. */
export function FailedCard({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <CenteredCard title={FAILED} description={<span role="alert">{FAILED_TEXT}</span>}>
      <title>{`${FAILED} · Talentz`}</title>
      <Button className="w-full" onClick={() => retry()}>
        Try again
      </Button>
    </CenteredCard>
  );
}

function Section({ title, text, alert, children }: { title: string; text: string; alert?: boolean; children: React.ReactNode }) {
  return (
    <div className="max-w-xl space-y-4" data-testid="problem">
      <title>{`${title} · Talentz`}</title>
      <div className="space-y-2" role={alert ? "alert" : undefined}>
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  );
}
