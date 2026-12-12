import Link from "next/link";

/** The same way back on every dashboard page. */
export function BackToDashboard() {
  return (
    <Link
      href="/dashboard"
      className="inline-block rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring print:hidden"
    >
      <span aria-hidden="true">← </span>Dashboard
    </Link>
  );
}
