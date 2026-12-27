import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { HelpChat } from "@/components/help/help-chat";
import { HelpLink } from "@/components/help/help-link";
import { requirePractitioner } from "@/lib/auth/session";
import { isDemoEmail } from "@/lib/demo";
import { signOut } from "../sign-in/actions";
import { DashboardNav } from "./dashboard-nav";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <DashboardNav
        account={
          <Suspense fallback={null}>
            <AccountMenu />
          </Suspense>
        }
      />
      <main className="w-full min-w-0 flex-1 px-6 py-10 lg:px-10 print:p-0">
        <div className="mx-auto max-w-5xl print:max-w-none">
          <div className="-mt-5 mb-2 flex justify-end text-sm text-muted-foreground print:hidden">
            <HelpLink icon />
          </div>
          {children}
        </div>
      </main>
      <HelpChat ai />
    </div>
  );
}

async function AccountMenu() {
  const practitioner = await requirePractitioner();
  const who = isDemoEmail(practitioner.email) ? "Demo visitor" : practitioner.email;
  const initials =
    practitioner.orgName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "T";
  return (
    <div className="flex items-center gap-3 px-1.5">
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-[#86d13c] text-sm font-bold text-ink"
      >
        {initials}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-semibold text-white">{practitioner.orgName}</p>
        <p className="truncate text-xs text-[#b9bdbb]">{who}</p>
      </div>
      <form action={signOut}>
        <button
          type="submit"
          title="Sign out"
          className="grid size-9 place-items-center rounded-md text-[#b9bdbb] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <LogOut aria-hidden="true" className="size-5" />
          <span className="sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
