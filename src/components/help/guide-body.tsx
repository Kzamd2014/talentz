import Link from "next/link";
import { Fragment } from "react";
import type { Block, Inline } from "@/lib/help/markdown";

const linkClass =
  "rounded-sm text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Guides link to each other by file name, so the links work on GitHub too. */
export const guideHref = (href: string) => href.replace(/^([a-z0-9-]+)\.md(#.*)?$/, "/help/$1$2");

function Words({ content, newTab = false }: { content: Inline[]; newTab?: boolean }) {
  return content.map((c, i) => {
    if (c.type === "bold") return <strong key={i}>{c.text}</strong>;
    if (c.type === "code") return <code key={i} className="rounded bg-muted px-1.5 py-0.5 text-[0.9em] break-words">{c.text}</code>;
    if (c.type === "link") {
      const href = guideHref(c.href);
      return href.startsWith("/help/") ? (
        <Link key={i} href={href} className={linkClass} {...(newTab ? { target: "_blank", prefetch: false } : {})}>
          {c.text}
          {newTab ? <span className="sr-only"> (opens in a new tab)</span> : null}
        </Link>
      ) : (
        <a key={i} href={href} className={linkClass}>
          {c.text}
        </a>
      );
    }
    return <Fragment key={i}>{c.text}</Fragment>;
  });
}

/** A guide's text. */
export function GuideBody({ blocks }: { blocks: Block[] }) {
  return (
    <div className="max-w-[68ch] space-y-4 leading-relaxed" data-testid="guide-body">
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          return (
            <h2 key={i} id={b.id} className="scroll-mt-6 pt-5 text-2xl font-semibold">
              {b.text}
            </h2>
          );
        }
        if (b.type === "paragraph") {
          return (
            <p key={i}>
              <Words content={b.content} />
            </p>
          );
        }
        if (b.type === "note") {
          return (
            <p key={i} className="rounded-lg border-l-4 border-brass bg-card px-4 py-3 shadow-xs">
              <Words content={b.content} />
            </p>
          );
        }
        const List = b.ordered ? "ol" : "ul";
        return (
          <List key={i} className={`${b.ordered ? "list-decimal" : "list-disc"} space-y-2 pl-6 marker:font-semibold marker:text-brass-foreground`}>
            {b.items.map((item, n) => (
              <li key={n} className="pl-1">
                <Words content={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

/** Part of a guide in the help chat: smaller, and links open a new tab so the page and the chat stay as they are. */
export function ChatBody({ blocks }: { blocks: Block[] }) {
  return blocks.map((b, i) => {
    if (b.type === "heading") {
      return (
        <p key={i} className="pt-1 font-semibold">
          {b.text}
        </p>
      );
    }
    if (b.type === "list") {
      const List = b.ordered ? "ol" : "ul";
      return (
        <List key={i} className={`${b.ordered ? "list-decimal" : "list-disc"} space-y-1.5 pl-5 marker:font-semibold marker:text-brass-foreground`}>
          {b.items.map((item, n) => (
            <li key={n}>
              <Words content={item} newTab />
            </li>
          ))}
        </List>
      );
    }
    return (
      <p key={i} className={b.type === "note" ? "border-l-4 border-brass pl-3" : undefined}>
        <Words content={b.content} newTab />
      </p>
    );
  });
}
