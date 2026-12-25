"use client";

import { CircleQuestionMark } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { guideForPath } from "@/lib/help/page-guides";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  icon?: boolean;
  /** For the footer: leave it out where the page's own header already has the link. */
  publicOnly?: boolean;
};

/**
 * "Help with this page": opens the guide for the page the reader is on, or the
 * Help home when there is none. It opens a new tab, so nothing typed on the
 * page is lost. Which guide goes with which page is in src/lib/help/page-guides.ts.
 */
export function HelpLink(props: Props) {
  // Reading the address waits for the request, hence the Suspense.
  return (
    <Suspense fallback={null}>
      <CurrentHelpLink {...props} />
    </Suspense>
  );
}

const under = (path: string, start: string) => path === start || path.startsWith(`${start}/`);

function CurrentHelpLink({ publicOnly, ...props }: Props) {
  const path = usePathname() ?? "";
  if (under(path, "/help")) return null;
  if (publicOnly && (under(path, "/dashboard") || under(path, "/manager"))) return null;
  return <HelpAnchor {...props} slug={guideForPath(path)} />;
}

function HelpAnchor({ slug, className, icon }: Props & { slug: string | null }) {
  return (
    <Link
      href={slug ? `/help/${slug}` : "/help"}
      target="_blank"
      prefetch={false}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm py-1 underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      {icon ? <CircleQuestionMark aria-hidden="true" className="size-4" /> : null}
      <span>
        {slug ? "Help with this page" : "Help"} <span className="sr-only">(opens in a new tab)</span>
      </span>
    </Link>
  );
}
