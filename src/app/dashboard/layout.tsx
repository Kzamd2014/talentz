import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { requirePractitioner } from "@/lib/auth/session";
import { isDemoEmail } from "@/lib/demo";
import { signOut } from "../sign-in/actions";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <Link href="/dashboard" className="font-semibold">
            Talentz
          </Link>
          <Suspense fallback={null}>
            <AccountMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

async function AccountMenu() {
  const practitioner = await requirePractitioner();
  return (
    <div className="flex items-center gap-4 text-sm">
      <span className="text-muted-foreground">
        {practitioner.orgName} · {isDemoEmail(practitioner.email) ? "Demo visitor" : practitioner.email}
      </span>
      <Link href="/dashboard/settings" className="underline-offset-4 hover:underline">
        Settings
      </Link>
      <form action={signOut}>
        <Button type="submit" variant="outline" size="sm">
          Sign out
        </Button>
      </form>
    </div>
  );
}
