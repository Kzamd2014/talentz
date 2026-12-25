import { unstable_rethrow } from "next/navigation";

/**
 * Runs a server action from an editor and gives `fallback` when it never
 * reached the server, for example with no connection. Without this the error
 * page would replace the editor and everything typed in it. Redirects (such as
 * to the sign-in page) still go through.
 */
export async function orOffline<T>(call: Promise<T>, fallback: T): Promise<T> {
  try {
    return await call;
  } catch (error) {
    unstable_rethrow(error);
    return fallback;
  }
}

export const OFFLINE_KEPT = "Talentz couldn't be reached, so nothing was saved. Your changes are still on this page. Check your connection and try again.";
export const OFFLINE = "Talentz couldn't be reached. Check your connection and try again.";
