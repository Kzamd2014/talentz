"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Holds a table that may be wider than the screen. When it is, the box can be
 * reached with Tab and scrolled with the arrow keys, under the name in
 * `label`; when everything fits, it adds no extra stop for keyboard users.
 */
export function ScrollTable({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth);
    const observer = new ResizeObserver(check);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      {...(scrolls ? { role: "region", tabIndex: 0, "aria-label": label } : {})}
      className={cn(
        "overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        // Columns sit closer together on a phone, so fewer tables need scrolling. The outer edges keep their own spacing.
        "max-sm:[&_:is(td,th):not(:first-child)]:pl-1.5 max-sm:[&_:is(td,th):not(:last-child)]:pr-1.5",
        className,
      )}
    >
      {children}
    </div>
  );
}
