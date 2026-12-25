/** Plain words for how a company sign-in or trial ended. Nothing the service sends is ever shown. */
import type { Refusal } from "@/lib/data/company-sign-in";

export type SignInProblem = Refusal | "expired" | "declined" | "service" | "required";
const PREFIX = "company_";

export const problemCode = (problem: SignInProblem) => `${PREFIX}${problem}`;

// The same for everyone, so it gives away nothing about who has to use company sign-in.
const EMAIL_INSTEAD = "You can try your email below instead. If your organization requires company sign-in, ask an owner of its Talentz for help.";
const PROBLEMS: Record<SignInProblem, string> = {
  changed: `Company sign-in was changed or turned off while you were signing in. Try again. ${EMAIL_INSTEAD}`,
  "no-email": `Your organization's sign-in service didn't tell us your email address. Ask your IT team to include it. ${EMAIL_INSTEAD}`,
  unconfirmed: `Your organization's sign-in service didn't confirm your email address. Ask your IT team to check it. ${EMAIL_INSTEAD}`,
  "other-domain": `Your address isn't at a domain your organization has set up for company sign-in. ${EMAIL_INSTEAD}`,
  "no-account": "Your sign-in worked, but you don't have a Talentz account with your organization yet. Ask an owner of its Talentz to invite you, then try again.",
  "other-org": "Your address already belongs to another organization on Talentz, so company sign-in can't open it. Use your email below instead.",
  "different-person": "This address was linked to a different account at your sign-in service. Ask an owner of your organization's Talentz to reset the links in Settings, Company sign-in.",
  expired: "That sign-in took too long or was started in another browser. Please try again.",
  declined: `Sign-in was cancelled or refused by your organization's sign-in service. Try again, or ask your IT team whether you have access to Talentz. ${EMAIL_INSTEAD}`,
  required: "Your organization asks you to sign in with your work account. Choose “Use company sign-in”.",
  service: `We couldn't finish signing you in with your organization's sign-in service. Please try again. ${EMAIL_INSTEAD}`,
};

const known = (code: string | undefined): SignInProblem | null => {
  const name = code?.startsWith(PREFIX) ? code.slice(PREFIX.length) : "";
  return Object.hasOwn(PROBLEMS, name) ? (name as SignInProblem) : null;
};

/** For the sign-in page, or undefined when the code isn't one of ours. */
export function companySignInMessage(code: string | undefined): string | undefined {
  const problem = known(code);
  return problem ? PROBLEMS[problem] : undefined;
}

const TRIALS: Partial<Record<SignInProblem, string>> = {
  changed: "The settings changed while you were trying them. Try again.",
  "no-email": "Signing in worked, but the service didn't send an email address. Add the email claim (or scope) to Talentz's app there, then try again.",
  unconfirmed: "Signing in worked, but the service says this address isn't confirmed, or belongs to a guest. Try with an ordinary work account.",
  "other-domain": "Signing in worked, but with an address that isn't at one of your proved domains. Prove its domain first, or sign in with another account.",
  expired: "The trial took too long or came back to another browser. Try again.",
  declined: "The service refused or cancelled the sign-in. Check that the account you used is allowed to use Talentz's app there.",
  service: "The service answered, but the sign-in couldn't be completed. Check the client ID and secret, and that the return address there matches the one below exactly.",
};

export function trialMessage(code: string | undefined): { ok: boolean; text: string } | undefined {
  if (code === "ok") return { ok: true, text: "It works. You can now turn on company sign-in." };
  const problem = known(code);
  return problem ? { ok: false, text: TRIALS[problem] ?? TRIALS.service! } : undefined;
}
