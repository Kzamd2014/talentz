import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectRedirect, form } from "@/test/actions";
import { requestSignInLink, signOut } from "./actions";

const auth = vi.hoisted(() => ({ api: { signInMagicLink: vi.fn(), signOut: vi.fn() } }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", async () => (await import("@/test/actions")).headersMock);
vi.mock("@/lib/auth/config", () => ({ getAuth: () => auth }));

beforeEach(() => vi.clearAllMocks());

describe("sign-in actions", () => {
  it("email a sign-in link to a tidied address, then show the check-email page", async () => {
    auth.api.signInMagicLink.mockResolvedValue({ status: true });
    await expectRedirect(requestSignInLink({}, form({ email: "  Pat@Org-A.test " })), "/sign-in/check-email");
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ email: "pat@org-a.test", callbackURL: "/dashboard", newUserCallbackURL: "/welcome" }),
      }),
    );
  });

  it("refuse an invalid address without sending anything", async () => {
    expect(await requestSignInLink({}, form({ email: "pat" }))).toEqual({ error: "Enter a valid email address.", email: "pat" });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("say so plainly when the email can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth.api.signInMagicLink.mockRejectedValue(new Error("smtp down"));
    const result = await requestSignInLink({}, form({ email: "pat@org-a.test" }));
    expect(result.error).toMatch(/couldn't send the email/);
    expect(JSON.stringify(result)).not.toContain("smtp");
  });

  it("sign out and go back to sign-in", async () => {
    await expectRedirect(signOut(), "/sign-in");
    expect(auth.api.signOut).toHaveBeenCalledTimes(1);
  });
});
