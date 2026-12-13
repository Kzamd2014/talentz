"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ClipboardList, House, ListChecks, Menu, Plus, Route, Settings, Users, X, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  current: (path: string) => boolean;
};

const MAIN: NavItem[] = [
  {
    href: "/dashboard",
    label: "Home",
    icon: House,
    current: (p) => p === "/dashboard",
  },
  {
    href: "/dashboard/assessments",
    label: "Assessments",
    icon: ClipboardList,
    current: (p) => p.startsWith("/dashboard/assessments"),
  },
  {
    href: "/dashboard/changes",
    label: "Change projects",
    icon: Route,
    current: (p) => p.startsWith("/dashboard/changes"),
  },
  {
    href: "/dashboard/people",
    label: "People",
    icon: Users,
    current: (p) => p.startsWith("/dashboard/people"),
  },
  {
    href: "/dashboard/plans",
    label: "Plans",
    icon: ListChecks,
    current: (p) => p.startsWith("/dashboard/plans"),
  },
];
const ORG: NavItem[] = [
  {
    href: "/dashboard/settings",
    label: "Settings",
    icon: Settings,
    current: (p) => p.startsWith("/dashboard/settings"),
  },
];

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * The dashboard's left sidebar. Always shown on wide screens; on phones it
 * opens as a slide-out menu from the top bar. `account` is the organization
 * and sign-out block, rendered on the server.
 */
export function DashboardNav({ account }: { account: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  // Following a link from the phone menu closes it.
  const closeAfterLinkClick = (e: MouseEvent) => {
    if ((e.target as Element).closest("a")) setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        openButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <div className="flex items-center gap-3 bg-ink px-4 py-3 text-white lg:hidden print:hidden">
        <button
          ref={openButton}
          type="button"
          aria-expanded={open}
          aria-controls="dashboard-sidebar"
          onClick={() => setOpen(true)}
          className={cn("grid size-10 place-items-center rounded-md hover:bg-white/10", focusRing)}
        >
          <Menu aria-hidden="true" className="size-6" />
          <span className="sr-only">Open menu</span>
        </button>
        <Link href="/dashboard" className={cn("rounded-sm", focusRing)}>
          <Wordmark onDark />
        </Link>
      </div>

      {open ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-[#0a1917]/50 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        id="dashboard-sidebar"
        onClick={closeAfterLinkClick}
        aria-label="Dashboard"
        className={cn(
          "flex-col bg-ink px-3.5 py-5 text-[#dce7e4] print:hidden",
          "lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0",
          open ? "fixed inset-y-0 left-0 z-50 flex w-72 overflow-y-auto shadow-xl" : "hidden",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-2.5 pb-6">
          <Link href="/dashboard" className={cn("rounded-sm text-white", focusRing)}>
            <Wordmark onDark />
          </Link>
          <button
            ref={closeButton}
            type="button"
            onClick={() => {
              setOpen(false);
              openButton.current?.focus();
            }}
            className={cn("grid size-9 place-items-center rounded-md hover:bg-white/10 lg:hidden", focusRing)}
          >
            <X aria-hidden="true" className="size-5" />
            <span className="sr-only">Close menu</span>
          </button>
        </div>

        <Link
          href="/dashboard/assessments/new"
          className={cn(
            "mb-3 flex items-center justify-center gap-2 rounded-lg bg-[#d9a24a] px-3 py-2.5 text-[15px] font-semibold text-ink transition-colors hover:bg-[#e2b264]",
            focusRing,
          )}
        >
          <Plus aria-hidden="true" className="size-5" />
          New assessment
        </Link>

        <Suspense fallback={<NavList pathname="" />}>
          <CurrentNavList />
        </Suspense>

        <div className="mt-auto border-t border-[#2e544d] pt-4">{account}</div>
      </aside>
    </>
  );
}

/** The links, with the current section marked. Reading the URL waits for the request, hence the Suspense above. */
function CurrentNavList() {
  return <NavList pathname={usePathname() ?? ""} />;
}

function NavList({ pathname }: { pathname: string }) {
  const link = (item: NavItem) => {
    const current = item.current(pathname);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={current ? "page" : undefined}
          className={cn(
            "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] text-[#dce7e4] transition-colors hover:bg-white/5 hover:text-white",
            current &&
              "bg-[#24453f] font-semibold text-white before:absolute before:inset-y-2 before:-left-3.5 before:w-1 before:rounded-r before:bg-brass",
            focusRing,
          )}
        >
          <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
          {item.label}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Main" className="space-y-4">
      <ul className="space-y-0.5">{MAIN.map(link)}</ul>
      <div>
        <p className="px-3 pb-1.5 text-xs font-medium tracking-wider text-[#8fa9a3] uppercase">Organization</p>
        <ul className="space-y-0.5">{ORG.map(link)}</ul>
      </div>
    </nav>
  );
}
