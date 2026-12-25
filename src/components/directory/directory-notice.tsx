import Link from "next/link";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getDirectoryNotice } from "@/lib/data/directory-check";
import { DIRECTORY_LABELS } from "@/lib/directory/providers";

const linkClass = "font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** For owners, on Home and People: staff directory changes waiting, or a connection that needs attention. */
export async function DirectoryNotice() {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return null;
  // Extra to these pages, so a problem here never stops them.
  const notice = await getDirectoryNotice(getDb(), practitioner.orgId).catch(() => null);
  if (!notice) return null;
  return (
    <section aria-label="Staff directory" className="max-w-2xl rounded-lg border bg-secondary px-4 py-3 text-sm" data-testid="directory-notice">
      {notice.kind === "review" ? (
        <p>
          Your staff directory has {notice.people.toLocaleString("en")} {notice.people === 1 ? "change" : "changes"} to your people list to review.{" "}
          <Link href="/dashboard/settings/connections/people" className={linkClass}>
            Review the changes
          </Link>
        </p>
      ) : (
        <p>
          Talentz can no longer read your {DIRECTORY_LABELS[notice.provider]} staff directory, so your people list isn&apos;t being checked for changes.{" "}
          <Link href="/dashboard/settings/connections" className={linkClass}>
            Go to Connections to reconnect
          </Link>
        </p>
      )}
    </section>
  );
}
