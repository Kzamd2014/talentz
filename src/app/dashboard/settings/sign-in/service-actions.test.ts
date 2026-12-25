import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as data from "@/lib/data/company-sign-in";
import * as demo from "@/lib/demo";
import * as oidc from "@/lib/sso/oidc";
import { DB, expectRedirect, form, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { removeServiceAction, requireServiceAction, saveServiceAction, startTrialAction, switchServiceAction, unlinkServiceAction } from "./service-actions";

const set = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/company-sign-in", () => ({ saveCompanySignIn: vi.fn(), serviceForTrial: vi.fn(), switchCompanySignIn: vi.fn(), removeCompanySignIn: vi.fn(), unlinkCompanySignIn: vi.fn(), requireCompanySignIn: vi.fn() }));
vi.mock("@/lib/sso/oidc", () => ({ startAtService: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));

const m = {
  save: vi.mocked(data.saveCompanySignIn),
  trial: vi.mocked(data.serviceForTrial),
  turn: vi.mocked(data.switchCompanySignIn),
  remove: vi.mocked(data.removeCompanySignIn),
  unlink: vi.mocked(data.unlinkCompanySignIn),
  require: vi.mocked(data.requireCompanySignIn),
};
const startAt = vi.mocked(oidc.startAtService);
const record = vi.mocked(activity.recordActivity);
const typed = { issuer: "https://acme.okta.com", clientId: "id", clientSecret: "top-secret" };
const calls = () => [saveServiceAction({}, form(typed)), startTrialAction(), switchServiceAction(true), removeServiceAction(), unlinkServiceAction(), requireServiceAction(true)];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

describe("company sign-in settings actions", () => {
  it("need a signed-in owner, and do nothing in the demo", async () => {
    signOut();
    for (const call of calls()) await expectRedirect(call, "/sign-in");
    sessionMock.requirePractitioner.mockReset();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    for (const call of calls()) expect((await call).error).toMatch(/Only an owner/);
    signIn();
    vi.mocked(demo.isDemo).mockReturnValue(true);
    for (const call of calls()) expect((await call).error).toMatch(/demo/);
    for (const fn of [...Object.values(m), startAt, record, set]) expect(fn).not.toHaveBeenCalled();
  });

  it("work in the owner's own organization and note each change without details", async () => {
    m.save.mockResolvedValue({ ok: true });
    m.turn.mockResolvedValue("ok");
    m.remove.mockResolvedValue(true);
    m.unlink.mockResolvedValue(true);
    await saveServiceAction({}, form(typed));
    await switchServiceAction(true);
    await switchServiceAction(false);
    m.require.mockResolvedValue("ok");
    await requireServiceAction(true);
    await requireServiceAction(false);
    await unlinkServiceAction();
    await removeServiceAction();
    for (const fn of Object.values(m).filter((fn) => fn !== m.trial)) expect(fn.mock.calls[0].slice(0, 2)).toEqual([DB, PRACTITIONER]);
    expect(record.mock.calls.map((c) => c.slice(2))).toEqual([["company_sign_in_saved"], ["company_sign_in_on"], ["company_sign_in_off"], ["company_sign_in_required"], ["company_sign_in_optional"], ["company_sign_in_unlinked"], ["company_sign_in_removed"]]);
  });

  it("say why it can't be required yet", async () => {
    m.require.mockResolvedValueOnce("not-on");
    expect((await requireServiceAction(true)).error).toMatch(/Turn on/);
    m.require.mockResolvedValueOnce("no-domain");
    expect((await requireServiceAction(true)).error).toMatch(/Prove/);
    expect(record).not.toHaveBeenCalled();
  });

  it("point at the field that is wrong, and never send the secret back", async () => {
    for (const [reason, field] of [["bad-issuer", "issuer"], ["shared-issuer", "issuer"], ["bad-client-id", "clientId"], ["bad-secret", "clientSecret"], ["secret-needed", "clientSecret"]] as const) {
      m.save.mockResolvedValueOnce({ ok: false, reason });
      const state = await saveServiceAction({}, form(typed));
      expect(state).toMatchObject({ field, issuer: typed.issuer, clientId: "id" });
      expect(JSON.stringify(state)).not.toContain("top-secret");
    }
    expect(record).not.toHaveBeenCalled();
  });

  it("start a trial as that owner, or say the service couldn't be read", async () => {
    const service = { orgId: "org-a", version: "v1", issuer: typed.issuer, clientId: "id", clientSecret: "top-secret" };
    m.trial.mockResolvedValue(service);
    startAt.mockResolvedValueOnce({ url: "https://acme.okta.com/authorize?x", attempt: { state: "s", nonce: "n", verifier: "v" } });
    await expectRedirect(startTrialAction(), "https://acme.okta.com/authorize?x");
    expect(set).toHaveBeenCalledTimes(1);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    startAt.mockRejectedValueOnce(new Error("details from the service"));
    expect((await startTrialAction()).error).toMatch(/couldn't read the service/);
    expect(JSON.stringify(log.mock.calls)).not.toContain("details from the service");
    log.mockRestore();
    m.trial.mockResolvedValue(null);
    expect((await startTrialAction()).error).toMatch(/client secret again/);
    expect(set).toHaveBeenCalledTimes(1);
  });
});
