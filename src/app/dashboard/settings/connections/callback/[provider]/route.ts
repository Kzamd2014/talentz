import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { finishConnection } from "@/lib/data/directory";
import { isDemo } from "@/lib/demo";
import { DIRECTORY_LABELS, isDirectoryProvider } from "@/lib/directory/providers";

const PAGE = "/dashboard/settings/connections";

/**
 * Where Microsoft or Google sends an owner back after approving (or not).
 * Anyone can be sent to this address, so everything it needs is checked in
 * finishConnection: the one-time state, and that this signed-in owner is the
 * one who started it.
 */
export async function GET(request: Request, { params }: RouteContext<"/dashboard/settings/connections/callback/[provider]">) {
  const practitioner = await requirePractitioner();
  const { provider } = await params;
  const query = new URL(request.url).searchParams;
  if (isDemo() || practitioner.role !== "owner" || !isDirectoryProvider(provider)) redirect(`${PAGE}?result=expired`);
  const result = await finishConnection(
    getDb(),
    { userId: practitioner.userId, orgId: practitioner.orgId },
    { provider, state: query.get("state") ?? "", code: query.has("error") ? null : query.get("code") },
  );
  if (result.ok) await recordActivity(getDb(), practitioner, "directory_connected", { text: DIRECTORY_LABELS[provider] });
  redirect(`${PAGE}?result=${result.ok ? "connected" : result.reason}`);
}
