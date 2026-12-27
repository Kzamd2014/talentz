import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { HelpChat } from "@/components/help/help-chat";

/** Help is open to everyone: no account, and nothing about the visitor is read. */
export default function HelpLayout({ children }: LayoutProps<"/help">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="bg-ink text-white print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3.5">
          <Link href="/" className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
            <Wordmark onDark />
          </Link>
          <nav aria-label="Help" className="flex items-center gap-5 text-sm">
            <Link href="/help" className="rounded-sm py-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
              All guides
            </Link>
            <Link
              href="/dashboard"
              prefetch={false}
              className="rounded-md border border-white/30 px-3 py-1.5 font-medium transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Go to your dashboard
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 print:max-w-none print:p-0">{children}</main>
      <HelpChat />
    </div>
  );
}
