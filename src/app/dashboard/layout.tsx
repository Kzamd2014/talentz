import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { requirePractitioner } from "@/lib/auth/session";
import { isDemoEmail } from "@/lib/demo";
import { signOut } from "../sign-in/actions";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="bg-ink text-white print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-3.5">
          <Link
            href="/dashboard"
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            <Wordmark onDark />
          </Link>
          <Suspense fallback={null}>
            <AccountMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

async function AccountMenu() {
  const practitioner = await requirePractitioner();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <span className="text-[#b9ccc8]">
        {practitioner.orgName} · {isDemoEmail(practitioner.email) ? "Demo visitor" : practitioner.email}
      </span>
      <Link
        href="/dashboard/people"
        className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        People
      </Link>
      <Link
        href="/dashboard/plans"
        className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Plans
      </Link>
      <Link
        href="/dashboard/settings"
        className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Settings
      </Link>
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
