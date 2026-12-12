import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/config";

// Better Auth's endpoints, including the sign-in link (/api/auth/magic-link/verify).
export async function GET(request: Request) {
  return toNextJsHandler(getAuth()).GET(request);
}

export async function POST(request: Request) {
  return toNextJsHandler(getAuth()).POST(request);
}
