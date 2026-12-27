import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { HelpChat } from "@/components/help/help-chat";
import { HelpLink } from "@/components/help/help-link";
import { requireManager } from "@/lib/auth/session";
import { isDemoEmail } from "@/lib/demo";
import { signOut } from "../sign-in/actions";

/** The manager view: a separate home for managers, who never reach the dashboard. */
export default function ManagerLayout({ children }: LayoutProps<"/manager">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="bg-ink text-white print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-3.5">
          <Link
            href="/manager"
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            <Wordmark onDark />
          </Link>
          <Suspense fallback={null}>
            <AccountMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 print:max-w-none print:p-0">
        <div className="-mt-5 mb-2 flex justify-end text-sm text-muted-foreground print:hidden">
          <HelpLink icon />
        </div>
        {children}
      </main>
      <HelpChat />
    </div>
  );
}

async function AccountMenu() {
  const manager = await requireManager();
  // Demo visitors have a made-up address; show the sample manager's name instead.
  const who = isDemoEmail(manager.email) ? manager.name || "Demo visitor" : manager.email;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <span className="text-[#cdc2e3]">
        {manager.orgName} · {who} · Manager
      </span>
      <form action={signOut}>
        <button
          type="submit"
          className="h-8 rounded-md border border-white/30 px-3 font-medium transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
