/**
 * The public address of this Talentz install, used in emails and sign-in
 * links. APP_URL wins; on Vercel, the project's production address is used
 * when APP_URL isn't set, so the one-click deploy needs no URL setting.
 */
export function appUrl(env: Record<string, string | undefined> = process.env): string {
  const url =
    env.APP_URL ||
    env.BETTER_AUTH_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    "http://localhost:3000";
  return url.replace(/\/+$/, "");
}
