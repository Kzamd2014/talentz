"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { CircleCheckBig, CircleQuestionMark, ClipboardList, Files, GraduationCap, House, ListChecks, Menu, Grid3x3, Network,
  MessageCircleQuestionMark, MessagesSquare, Plus, Route, Settings, TrendingUp, Users, Waypoints, X, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  current: (path: string) => boolean;
};

const GROUPS: { label?: string; items: NavItem[] }[] = [
  {
    items: [
      {
        href: "/dashboard",
        label: "Home",
        icon: House,
        current: (p) => p === "/dashboard",
      },
      {
        href: "/dashboard/ask",
        label: "Ask a question",
        icon: MessageCircleQuestionMark,
        current: (p) => p.startsWith("/dashboard/ask"),
      },
      {
        href: "/dashboard/actions",
        label: "Actions",
        icon: CircleCheckBig,
        current: (p) => p.startsWith("/dashboard/actions"),
      },
    ],
  },
  {
    label: "Surveys and change",
    items: [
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
        href: "/dashboard/training",
        label: "Training",
        icon: GraduationCap,
        current: (p) => p.startsWith("/dashboard/training"),
      },
      {
        href: "/dashboard/impact",
        label: "Impact",
        icon: TrendingUp,
        current: (p) => p.startsWith("/dashboard/impact"),
      },
    ],
  },
  {
    label: "Talent",
    items: [
      {
        href: "/dashboard/feedback",
        label: "360 feedback",
        icon: MessagesSquare,
        current: (p) => p.startsWith("/dashboard/feedback"),
      },
      {
        href: "/dashboard/reviews",
        label: "Talent reviews",
        icon: Grid3x3,
        current: (p) => p.startsWith("/dashboard/reviews"),
      },
      {
        href: "/dashboard/succession",
        label: "Succession",
        icon: Network,
        current: (p) => p.startsWith("/dashboard/succession"),
      },
      {
        href: "/dashboard/roles",
        label: "Roles and paths",
        icon: Waypoints,
        current: (p) => p.startsWith("/dashboard/roles"),
      },
      {
        href: "/dashboard/plans",
        label: "Plans",
        icon: ListChecks,
        current: (p) => p.startsWith("/dashboard/plans"),
      },
      {
        href: "/dashboard/people",
        label: "People",
        icon: Users,
        current: (p) => p.startsWith("/dashboard/people"),
      },
    ],
  },
  {
    label: "Organization",
    items: [
      {
        href: "/dashboard/templates",
        label: "Templates",
        icon: Files,
        current: (p) => p.startsWith("/dashboard/templates"),
      },
      {
        href: "/dashboard/settings",
        label: "Settings",
        icon: Settings,
        current: (p) => p.startsWith("/dashboard/settings"),
      },
      {
        href: "/help",
        label: "Help",
        icon: CircleQuestionMark,
        current: () => false,
      },
    ],
  },
];

const focusRing = "scroll-my-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * The dashboard's left sidebar. Always shown on wide screens; on phones it
 * opens as a slide-out menu from the top bar. `account` is the organization
 * and sign-out block, rendered on the server.
 */
export function DashboardNav({ account }: { account: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);

  // Closing with the button or Escape puts focus back on "Open menu", once the page behind is reachable again.
  const returnFocus = useRef(false);
  const closeMenu = () => {
    returnFocus.current = true;
    setOpen(false);
  };
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    openButton.current?.focus();
  }, [open]);

  // Following a link from the phone menu closes it.
  const closeAfterLinkClick = (e: MouseEvent) => {
    if ((e.target as Element).closest("a")) setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    // On phones the open menu sits over the page: everything else is out of reach until it closes.
    // The backdrop stays reachable, because tapping it closes the menu.
    const behind = [...(panel.current?.parentElement?.children ?? [])].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== panel.current && el !== backdrop.current && !el.hasAttribute("inert"),
    );
    for (const el of behind) el.inert = true;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeMenu();
        return;
      }
      // While the phone menu is open, Tab stays inside it.
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].filter(
        (el) => el.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = panel.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      for (const el of behind) el.inert = false;
    };
  }, [open]);

  return (
    <>
      <header className="flex items-center gap-3 bg-ink px-4 py-3 text-white lg:hidden print:hidden">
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
      </header>

      {open ? (
        <div
          ref={backdrop}
          data-testid="menu-backdrop"
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-[#000000]/50 lg:hidden"
          onClick={closeMenu}
        />
      ) : null}

      <aside
        ref={panel}
        id="dashboard-sidebar"
        onClick={closeAfterLinkClick}
        aria-label="Dashboard"
        className={cn(
          "flex-col bg-ink px-3.5 py-5 text-[#e1e4e2] print:hidden",
          "lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto",
          open ? "fixed inset-y-0 left-0 z-50 flex w-72 overflow-y-auto shadow-xl" : "hidden",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-2.5 pb-6 lg:pb-4">
          <Link href="/dashboard" className={cn("rounded-sm text-white", focusRing)}>
            <Wordmark onDark />
          </Link>
          <button
            ref={closeButton}
            type="button"
            onClick={closeMenu}
            className={cn("grid size-9 place-items-center rounded-md hover:bg-white/10 lg:hidden", focusRing)}
          >
            <X aria-hidden="true" className="size-5" />
            <span className="sr-only">Close menu</span>
          </button>
        </div>

        <Link
          href="/dashboard/assessments/new"
          className={cn(
            "mb-3 flex items-center justify-center gap-2 rounded-lg bg-[#86d13c] px-3 py-2.5 text-[15px] font-semibold text-ink transition-colors hover:bg-[#9edb62]",
            focusRing,
          )}
        >
          <Plus aria-hidden="true" className="size-5" />
          New assessment
        </Link>

        <Suspense fallback={<NavList pathname="" />}>
          <CurrentNavList />
        </Suspense>

        <div className="mt-auto pt-4">
          <div className="border-t border-[#3a3d3c] pt-4">{account}</div>
        </div>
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
            "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] text-[#e1e4e2] transition-colors lg:py-1.5 hover:bg-white/5 hover:text-white",
            current &&
              "bg-[#2b302d] font-semibold text-white before:absolute before:inset-y-2 before:-left-3.5 before:w-1 before:rounded-r before:bg-[#86d13c]",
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
    <nav aria-label="Main" className="space-y-4 lg:space-y-3">
      {GROUPS.map(({ label, items }) => (
        <div key={label ?? "start"}>
          {label ? <p aria-hidden="true" className="px-3 pb-1.5 text-xs font-medium tracking-wider text-[#a9adab] uppercase lg:pb-1">{label}</p> : null}
          <ul aria-label={label} className="space-y-0.5">
            {items.map(link)}
          </ul>
        </div>
      ))}
    </nav>
  );
}
