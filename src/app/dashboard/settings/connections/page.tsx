import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlanLive } from "@/app/dashboard/plans/plan-forms";
import { LocalTime } from "@/app/dashboard/settings/local-time";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type ConnectionView, getConnection } from "@/lib/data/directory";
import { isDemo } from "@/lib/demo";
import { CHECK_PROBLEMS, connectResult } from "@/lib/directory/messages";
import { directoryName } from "@/lib/directory/demo";
import { DIRECTORY_LABELS, type DirectoryProvider, enabledDirectoryProviders } from "@/lib/directory/providers";
import { ConnectButton, DisconnectButton } from "./connection-forms";

export const metadata: Metadata = { title: "Connections · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const cardClass = "max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm";

/** How an administrator takes the approval away on the provider's side too. */
const REMOVE_APPROVAL: Record<DirectoryProvider, string> = {
  microsoft: "To remove the approval at Microsoft as well, an administrator opens the Microsoft Entra admin center, goes to Enterprise applications, chooses your Talentz app and deletes it.",
  google: "Talentz also asks Google to end its access. To check, the person who approved it opens their Google Account, goes to Security, then their connections to third-party apps.",
};

export default function ConnectionsPage({ searchParams }: PageProps<"/dashboard/settings/connections">) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        <Link href="/dashboard/settings" className={linkClass}>
          <span aria-hidden="true">← </span>Settings
        </Link>
      </p>
      <h1 id="connections-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
        Connections
      </h1>
      <PlanLive />
      <Suspense fallback={<PageSkeleton />}>
        <Connections searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Connections({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const practitioner = await requirePractitioner();
  const result = connectResult((await searchParams).result);
  if (practitioner.role !== "owner") {
    return (
      <p className="max-w-2xl text-sm" data-testid="connections-readonly">
        Only an owner can connect your organization&apos;s staff directory.
      </p>
    );
  }
  const connection = await getConnection(getDb(), practitioner.orgId);
  const demo = isDemo();
  const providers = demo ? [] : enabledDirectoryProviders();
  // Messages about a connection are only true while it is still there.
  const shown = result?.needsConnection && !connection ? null : result;
  return (
    <>
      {/* The button that was pressed is gone, so land on the heading above the message. */}
      {shown ? <FocusOnMount id="connections-heading" /> : null}
      {shown ? (
        <p
          role={shown.ok ? "status" : "alert"}
          className={`max-w-2xl rounded-lg border px-4 py-3 text-sm ${shown.ok ? "bg-secondary" : "border-destructive/40 bg-card"}`}
          data-testid="connection-result"
        >
          {shown.text}
        </p>
      ) : null}
      {connection ? (
        <Connected connection={connection} canReconnect={providers.includes(connection.provider)} />
      ) : demo ? (
        <DemoNotConnected />
      ) : providers.length ? (
        <NotConnected providers={providers} />
      ) : (
        <NotSetUp />
      )}
    </>
  );
}

function WhatIsRead() {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      <li>
        Microsoft and Google give access to your whole staff list, not to chosen departments. You choose the departments
        to bring in, and Talentz keeps nothing about anyone else.
      </li>
      <li>Access is read-only. Talentz can&apos;t change your directory.</li>
      <li>It never asks for email, files, calendars, phone numbers or photos.</li>
      <li>After you choose departments, Talentz checks them for changes once a day. It keeps only the number of changes, and nothing changes until an owner applies them.</li>
      <li>Connecting adds nobody and sends nothing to anyone.</li>
      <li>It is never linked to surveys. Answers stay anonymous.</li>
    </ul>
  );
}

function DemoNotConnected() {
  return (
    <section aria-labelledby="directory-heading" className={cardClass} data-testid="demo-directory">
      <h2 id="directory-heading" className="text-xl font-semibold">
        Staff directory
      </h2>
      <p className="text-sm">
        On your own Talentz, an owner can connect Microsoft 365 or Google Workspace here to keep the people list current.
        In the demo you can try it with a made-up directory: it has new starters, a team move, a changed email and someone
        who has left. Nothing is sent to Microsoft or Google.
      </p>
      <h3 className="font-medium">What connecting a real one means</h3>
      <WhatIsRead />
      <ConnectButton provider="demo" label="Connect the made-up directory" />
    </section>
  );
}

function NotConnected({ providers }: { providers: DirectoryProvider[] }) {
  return (
    <section aria-labelledby="directory-heading" className={cardClass}>
      <h2 id="directory-heading" className="text-xl font-semibold">
        Staff directory
      </h2>
      <p className="text-sm" data-testid="directory-preview-label">
        <span className="rounded-md border px-1.5 py-0.5 text-xs font-medium">Preview</span> New, and not yet tried with a real
        Microsoft 365 or Google Workspace organization. Check each preview before you apply it.
      </p>
      <p className="text-sm text-muted-foreground">
        Connect your organization&apos;s staff directory to keep your people list current without uploading files. An
        administrator of your Microsoft or Google organization has to approve it.
      </p>
      <h3 className="font-medium">Before you connect</h3>
      <WhatIsRead />
      <div className="flex flex-wrap gap-3">
        {providers.map((p) => (
          <ConnectButton key={p} provider={p} label={`Connect ${DIRECTORY_LABELS[p]}`} />
        ))}
      </div>
    </section>
  );
}

function Connected({ connection, canReconnect }: { connection: ConnectionView; canReconnect: boolean }) {
  const demo = isDemo();
  const name = demo ? "Made-up staff directory" : directoryName(connection.provider);
  const { added = 0, changed = 0, left = 0 } = connection.waiting ?? {};
  const waiting = added + changed + left;
  const ended = connection.status === "needs_reconnect";
  return (
    <section aria-labelledby="directory-heading" className={cardClass} data-testid="directory-connected">
      <h2 id="directory-heading" className="text-xl font-semibold">
        {name}
      </h2>
      <p className="text-sm font-medium" data-testid="directory-status">
        {ended ? `${name} has ended Talentz's access. Reconnect to keep your people list current.` : "Connected"}
      </p>
      <p className="text-sm wrap-anywhere text-muted-foreground">
        Connected by {demo ? "you" : (connection.connectedBy ?? "a colleague who has left")} on <LocalTime iso={connection.connectedAt.toISOString()} />.
      </p>
      {!ended && connection.checkedAt ? (
        <p className="text-sm" data-testid="directory-checked">
          {connection.problem ? "Last tried to check for changes on" : "Last checked for changes on"} <LocalTime iso={connection.checkedAt.toISOString()} />.{" "}
          {connection.problem ? CHECK_PROBLEMS[connection.problem] : waiting ? `${waiting.toLocaleString("en")} ${waiting === 1 ? "change" : "changes"} to your people list to review.` : "Nothing to review."}
        </p>
      ) : null}
      {ended ? null : (
        <p className="text-sm">
          <Link href="/dashboard/settings/connections/people" className={linkClass}>
            {waiting ? "Review the changes" : "Choose departments and bring in people"}
          </Link>
        </p>
      )}
      <h3 className="font-medium">{demo ? "What connecting a real one means" : "What Talentz reads"}</h3>
      <WhatIsRead />
      <div className="flex flex-wrap items-start gap-3">
        {canReconnect ? <ConnectButton provider={connection.provider} label={`Reconnect ${name}`} /> : null}
        <DisconnectButton name={directoryName(connection.provider)} />
      </div>
      <p className="text-sm text-muted-foreground">
        {demo ? "This is the demo's made-up directory. Nothing is sent to Microsoft or Google." : `Disconnecting deletes Talentz's access straight away. ${REMOVE_APPROVAL[connection.provider]}`}
      </p>
    </section>
  );
}

function NotSetUp() {
  return (
    <section aria-labelledby="directory-heading" className={cardClass} data-testid="connections-not-set-up">
      <h2 id="directory-heading" className="text-xl font-semibold">
        Staff directory
      </h2>
      <p className="text-sm">
        Connections aren&apos;t set up on this Talentz. Whoever runs it can add keys for Microsoft 365 or Google Workspace;
        the settings are listed in the file .env.example.
      </p>
      <p className="text-sm">
        Everything works without this. You can add people by hand or{" "}
        <Link href="/dashboard/people/import" className={linkClass}>
          import a file
        </Link>
        .
      </p>
    </section>
  );
}
