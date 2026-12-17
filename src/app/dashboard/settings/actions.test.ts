import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as ai from "@/lib/data/ai";
import * as demo from "@/lib/demo";
import * as privacy from "@/lib/data/privacy";
import { DB, expectRedirect, form, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import * as retention from "@/lib/data/retention";
import * as pseudonyms from "@/lib/data/pseudonyms";
import * as talent from "@/lib/data/talent-settings";
import { saveAiSettingsAction, savePrivacySettingsAction, saveRetentionAction, saveTalentSettingsAction, setPseudonymousAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/ai", () => ({ saveAiSettings: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/data/privacy", () => ({ savePrivacySettings: vi.fn() }));
vi.mock("@/lib/data/retention", () => ({ saveRetentionSettings: vi.fn() }));
vi.mock("@/lib/data/pseudonyms", () => ({ setPseudonymous: vi.fn() }));
vi.mock("@/lib/data/talent-settings", () => ({ saveTalentSettings: vi.fn(async () => true) }));

const save = vi.mocked(ai.saveAiSettings);
const isDemo = vi.mocked(demo.isDemo);
const fields = { provider: "anthropic", baseUrl: "", model: "claude-sonnet-5-5", apiKey: "sk-ant-test", orgId: "org-b" };

beforeEach(() => {
  vi.clearAllMocks();
  isDemo.mockReturnValue(false);
  signIn();
});

describe("AI settings action", () => {
  it("needs a signed-in practitioner and touches nothing otherwise", async () => {
    signOut();
    await expectRedirect(saveAiSettingsAction({}, form(fields)), "/sign-in");
    expect(save).not.toHaveBeenCalled();
  });

  it("saves settings for the practitioner's organization, ignoring any org id sent", async () => {
    save.mockResolvedValue({ ok: true });
    const result = await saveAiSettingsAction({}, form(fields));
    expect(save).toHaveBeenCalledWith(DB, "org-a", { provider: "anthropic", baseUrl: "", model: "claude-sonnet-5-5", apiKey: "sk-ant-test" });
    expect(result).toMatchObject({ ok: true });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "ai_settings_changed");
    expect(JSON.stringify(vi.mocked(activity.recordActivity).mock.calls)).not.toContain("sk-ant-test");
    expect(JSON.stringify(result)).not.toContain("sk-ant-test");
    expect(await saveAiSettingsAction({}, form({ provider: "none" }))).toMatchObject({ ok: true, message: expect.stringMatching(/AI is off/) });
  });

  it("refuses members: only owners change AI settings", async () => {
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await saveAiSettingsAction({}, form(fields))).toEqual({ error: "Only an owner of your organization can do this." });
    expect(save).not.toHaveBeenCalled();
  });

  it("passes on errors, and is turned off in the demo", async () => {
    save.mockResolvedValue({ ok: false, error: "Enter the API key." });
    expect(await saveAiSettingsAction({}, form(fields))).toEqual({ error: "Enter the API key." });
    save.mockClear();
    isDemo.mockReturnValue(true);
    expect(await saveAiSettingsAction({}, form(fields))).toEqual({ error: "AI settings are turned off in the demo." });
    expect(save).not.toHaveBeenCalled();
  });
});

describe("privacy notice settings action", () => {
  const savePrivacy = vi.mocked(privacy.savePrivacySettings);
  const typed = { contact: " Jo in HR ", policyUrl: "https://org-a.test/privacy", orgId: "org-b" };

  it("needs a signed-in practitioner and touches nothing otherwise", async () => {
    signOut();
    await expectRedirect(savePrivacySettingsAction({}, form(typed)), "/sign-in");
    expect(savePrivacy).not.toHaveBeenCalled();
  });

  it("saves the contact and policy link for the owner's organization, ignoring any org id sent", async () => {
    savePrivacy.mockResolvedValue(true);
    expect(await savePrivacySettingsAction({}, form(typed))).toMatchObject({ ok: true });
    expect(savePrivacy).toHaveBeenCalledWith(DB, "org-a", { contact: "Jo in HR", policyUrl: "https://org-a.test/privacy" });
  });

  it("refuses a link that isn't https, keeping what was typed", async () => {
    const result = await savePrivacySettingsAction({}, form({ contact: "", policyUrl: "http://org-a.test" }));
    expect(result.fieldErrors?.policyUrl).toMatch(/https:\/\//);
    expect(result.values).toEqual({ contact: "", policyUrl: "http://org-a.test" });
    expect(savePrivacy).not.toHaveBeenCalled();
  });

  it("refuses practitioners who aren't owners", async () => {
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await savePrivacySettingsAction({}, form(typed))).toEqual({ error: "Only an owner of your organization can do this." });
    expect(savePrivacy).not.toHaveBeenCalled();
  });
});

describe("retention settings action", () => {
  const saveRetention = vi.mocked(retention.saveRetentionSettings);
  const typed = { inviteDays: "14", commentMonths: "12", planMonths: "6", reviewMonths: "18", orgId: "org-b" };

  it("needs a signed-in practitioner and touches nothing otherwise", async () => {
    signOut();
    await expectRedirect(saveRetentionAction({}, form(typed)), "/sign-in");
    expect(saveRetention).not.toHaveBeenCalled();
  });

  it("saves for the owner's organization and records that it changed", async () => {
    saveRetention.mockResolvedValue(true);
    expect(await saveRetentionAction({}, form(typed))).toMatchObject({ ok: true });
    expect(saveRetention).toHaveBeenCalledWith(DB, "org-a", { inviteDays: 14, commentMonths: 12, planMonths: 6, reviewMonths: 18 });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "retention_changed");
  });

  it("refuses numbers out of range, practitioners who aren't owners, and the demo", async () => {
    const result = await saveRetentionAction({}, form({ ...typed, inviteDays: "0" }));
    expect(result.fieldErrors?.inviteDays).toMatch(/from 1 to 3650/);
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await saveRetentionAction({}, form(typed))).toEqual({ error: "Only an owner of your organization can do this." });
    isDemo.mockReturnValue(true);
    expect((await saveRetentionAction({}, form(typed))).error).toMatch(/demo/);
    expect(saveRetention).not.toHaveBeenCalled();
  });
});

describe("pseudonymous mode action", () => {
  const setMode = vi.mocked(pseudonyms.setPseudonymous);

  it("needs a signed-in owner", async () => {
    signOut();
    await expectRedirect(setPseudonymousAction({}, form({ pseudonymous: "on" })), "/sign-in");
    signIn();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await setPseudonymousAction({}, form({ pseudonymous: "on" }))).toEqual({ error: "Only an owner of your organization can do this." });
    expect(setMode).not.toHaveBeenCalled();
  });

  it("turns it on and off in the owner's own organization and records it", async () => {
    setMode.mockResolvedValue("ok");
    expect((await setPseudonymousAction({}, form({ pseudonymous: "on", orgId: "org-b" }))).message).toMatch(/is on/);
    expect(setMode).toHaveBeenCalledWith(DB, "org-a", PRACTITIONER.userId, true);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "pseudonymous_turned_on");
    expect((await setPseudonymousAction({}, form({ pseudonymous: "off" }))).message).toMatch(/is off/);
    expect(setMode).toHaveBeenLastCalledWith(DB, "org-a", PRACTITIONER.userId, false);
    expect(activity.recordActivity).toHaveBeenLastCalledWith(DB, expect.anything(), "pseudonymous_turned_off");
    setMode.mockResolvedValue("not-owner");
    expect((await setPseudonymousAction({}, form({ pseudonymous: "on" }))).error).toMatch(/Only an owner/);
  });
});

describe("saveTalentSettingsAction", () => {
  const saveTalent = vi.mocked(talent.saveTalentSettings);

  it("needs a signed-in owner", async () => {
    signOut();
    await expectRedirect(saveTalentSettingsAction({}, form({ managersCanPropose: "on" })), "/sign-in");
    signIn();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect((await saveTalentSettingsAction({}, form({ managersCanPropose: "on" }))).error).toBeTruthy();
    expect(saveTalent).not.toHaveBeenCalled();
  });

  it("saves both switches for the owner's organization, unchecked meaning off", async () => {
    signIn();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "owner" });
    expect(await saveTalentSettingsAction({}, form({ managersCanPropose: "on" }))).toEqual({ message: "Saved." });
    expect(saveTalent).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, { managersCanPropose: true, sharePlacementWithPerson: false });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: PRACTITIONER.orgId }), "talent_settings_changed");
  });
});
