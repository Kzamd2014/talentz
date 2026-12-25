import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth/config";
import { getSignedInUser } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { finishTrial, serviceForTrial, settleCompanySignIn } from "@/lib/data/company-sign-in";
import { attemptCookie, attemptCookieName, readAttempt, returnUrl, type Waiting } from "@/lib/sso/attempt";
import { problemCode, type SignInProblem } from "@/lib/sso/messages";
import { type Claims, finishAtService } from "@/lib/sso/oidc";

const SETTINGS = "/dashboard/settings/sign-in";

/**
 * Where an organization's sign-in service sends people back. Anyone can be
 * sent to this address, so nothing in it is believed until it matches the
 * cookie this browser was given when it left.
 */
export async function GET(request: Request, { params }: RouteContext<"/sign-in/company/return/[organization]">) {
  const { organization } = await params;
  const jar = await cookies();
  const waiting = readAttempt(jar.get(attemptCookieName())?.value);
  // Used up, whatever happens next.
  jar.set(attemptCookie(""));
  if (!waiting || waiting.orgId !== organization) redirect(`/sign-in?error=${problemCode("expired")}`);
  redirect(await finish(request, waiting));
}

async function finish(request: Request, waiting: Waiting): Promise<string> {
  try {
    return await (waiting.trialBy ? trial(request, waiting) : signIn(request, waiting));
  } catch (error) {
    // The name only: a database error repeats what was being saved.
    console.error("Could not finish company sign-in", error instanceof Error ? error.name : "");
    return waiting.trialBy ? `${SETTINGS}?trial=${problemCode("service")}` : `/sign-in?error=${problemCode("service")}`;
  }
}

type Asked = { ok: true; claims: Claims } | { ok: false; problem: SignInProblem };

async function ask(request: Request, waiting: Waiting): Promise<Asked> {
  const query = new URL(request.url).searchParams;
  // A reply without the right state isn't an answer to this attempt, even to say no.
  if (query.get("state") !== waiting.state) return { ok: false, problem: "expired" };
  if (query.has("error")) return { ok: false, problem: "declined" };
  const service = await serviceForTrial(getDb(), waiting.orgId);
  if (!service || service.version !== waiting.version) return { ok: false, problem: "changed" };
  // The app's own address, not the request's, which a proxy may have rewritten.
  const returned = new URL(returnUrl(waiting.orgId));
  returned.search = query.toString();
  try {
    return { ok: true, claims: await finishAtService(service, returned, waiting) };
  } catch (error) {
    // The name and code only: the message can hold the service's reply.
    console.error("Company sign-in failed", error instanceof Error ? error.name : "", (error as { code?: unknown })?.code ?? "");
    return { ok: false, problem: "service" };
  }
}

async function signIn(request: Request, waiting: Waiting): Promise<string> {
  const back = (problem: SignInProblem) => `/sign-in?error=${problemCode(problem)}`;
  const asked = await ask(request, waiting);
  if (!asked.ok) return back(asked.problem);
  const settled = await settleCompanySignIn(getDb(), waiting, asked.claims);
  if (!settled.ok) return back(settled.reason);
  if (settled.joined) await recordActivity(getDb(), { orgId: waiting.orgId, userId: settled.userId, email: settled.email }, "colleague_joined");
  const session = await getAuth().api.createCompanySession({ body: { userId: settled.userId, orgId: waiting.orgId }, headers: await headers() });
  // Managers are sent on to their own home from there.
  return session.ok ? "/dashboard" : back("service");
}

async function trial(request: Request, waiting: Waiting): Promise<string> {
  const back = (result: string) => `${SETTINGS}?trial=${result}`;
  const signedIn = await getSignedInUser();
  if (!signedIn || signedIn.id !== waiting.trialBy || signedIn.orgId !== waiting.orgId || signedIn.role !== "owner") return back(problemCode("expired"));
  const asked = await ask(request, waiting);
  if (!asked.ok) return back(problemCode(asked.problem));
  const result = await finishTrial(getDb(), { orgId: waiting.orgId, userId: signedIn.id }, waiting, asked.claims);
  return back(result.ok ? "ok" : problemCode(result.reason));
}
