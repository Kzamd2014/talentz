import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Quick first check: visitors with no session cookie go straight to sign-in.
 * This only looks for the cookie. Every page and action still checks the
 * session properly on the server (see src/lib/auth/session.ts).
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/dashboard/:path*", "/manager", "/manager/:path*", "/welcome"],
};
