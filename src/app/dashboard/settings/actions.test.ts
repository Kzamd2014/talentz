import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as ai from "@/lib/data/ai";
import * as channels from "@/lib/data/channels";
import * as fairness from "@/lib/data/fairness-fields";
import * as demo from "@/lib/demo";
import * as privacy from "@/lib/data/privacy";
import { DB, expectRedirect, form, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import * as retention from "@/lib/data/retention";
import * as pseudonyms from "@/lib/data/pseudonyms";
import * as talent from "@/lib/data/talent-settings";
import { addFairnessFieldAction, removeFairnessFieldAction, saveAiSettingsAction, saveChannelSettingsAction, savePrivacySettingsAction, saveRetentionAction, saveTalentSettingsAction, sendTestMessageAction, setPseudonymousAction, updateFairnessChoicesAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/ai", () => ({ saveAiSettings: vi.fn() }));
vi.mock("@/lib/data/fairness-fields", () => ({ addFairnessField: vi.fn(), updateFairnessChoices: vi.fn(), removeFairnessField: vi.fn(), MAX_FAIRNESS_FIELDS: 3 }));
vi.mock("@/lib/data/channels", () => ({ saveChannelSettings: vi.fn(), sendTestMessage: vi.fn() }));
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

describe("Slack and Teams channel actions", () => {
  const saveChannels = vi.mocked(channels.saveChannelSettings);
  const sendTest = vi.mocked(channels.sendTestMessage);
  const hook = "https://hooks.slack.com/services/T0/B0/secretvalue1";
  const typed = { kind: "slack", team: hook, practitioners: "", removePractitioners: "on", orgId: "org-b" };

  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(saveChannelSettingsAction({}, form(typed)), "/sign-in");
    await expectRedirect(sendTestMessageAction("team"), "/sign-in");
    expect(saveChannels).not.toHaveBeenCalled();
    expect(sendTest).not.toHaveBeenCalled();
  });

  it("save for the owner's organization, never echoing the address", async () => {
    saveChannels.mockResolvedValue({ ok: true });
    const result = await saveChannelSettingsAction({}, form(typed));
    expect(saveChannels).toHaveBeenCalledWith(DB, "org-a", { kind: "slack", team: hook, practitioners: "", removeTeam: false, removePractitioners: true });
    expect(result).toMatchObject({ ok: true, message: expect.stringMatching(/encrypted/) });
    expect(JSON.stringify(result)).not.toContain("secretvalue1");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "channel_settings_changed");
    expect(JSON.stringify(vi.mocked(activity.recordActivity).mock.calls)).not.toContain("secretvalue1");
    saveChannels.mockResolvedValue({ ok: false, errors: { team: "Paste a Slack webhook address." } });
    expect(await saveChannelSettingsAction({}, form(typed))).toEqual({
      fieldErrors: { team: "Paste a Slack webhook address." },
      values: { team: hook, practitioners: "" },
    });
  });

  it("refuse members and the demo", async () => {
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await saveChannelSettingsAction({}, form(typed))).toEqual({ error: "Only an owner of your organization can do this." });
    expect(await sendTestMessageAction("team")).toEqual({ message: "Only an owner of your organization can do this." });
    signIn();
    isDemo.mockReturnValue(true);
    expect((await saveChannelSettingsAction({}, form(typed))).error).toMatch(/demo/);
    expect((await sendTestMessageAction("team")).message).toMatch(/demo/);
    expect(saveChannels).not.toHaveBeenCalled();
    expect(sendTest).not.toHaveBeenCalled();
  });

  it("send a test message to the chosen channel and say how it went", async () => {
    sendTest.mockResolvedValue({ ok: true });
    expect(await sendTestMessageAction("practitioners")).toEqual({ ok: true, message: "Sent. Check the channel." });
    expect(sendTest).toHaveBeenCalledWith(DB, "org-a", "practitioners");
    await sendTestMessageAction("anything" as "team");
    expect(sendTest).toHaveBeenLastCalledWith(DB, "org-a", "team");
    sendTest.mockResolvedValue({ ok: false, error: "Slack said 404." });
    expect((await sendTestMessageAction("team")).message).toMatch(/didn't arrive: Slack said 404/);
    sendTest.mockResolvedValue(null);
    expect((await sendTestMessageAction("team")).message).toMatch(/Save an address/);
  });
});

describe("fairness field actions", () => {
  const add = vi.mocked(fairness.addFairnessField);
  const update = vi.mocked(fairness.updateFairnessChoices);
  const remove = vi.mocked(fairness.removeFairnessField);
  const FIELD = "11111111-1111-4111-8111-111111111111";

  it("need a signed-in owner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(addFairnessFieldAction({}, form({ name: "Gender", choices: "A\nB" })), "/sign-in");
    await expectRedirect(removeFairnessFieldAction(FIELD), "/sign-in");
    signIn();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await addFairnessFieldAction({}, form({ name: "Gender", choices: "A\nB" }))).toEqual({ error: "Only an owner of your organization can do this." });
    expect(await updateFairnessChoicesAction(FIELD, {}, form({ choices: "A\nB" }))).toEqual({ error: "Only an owner of your organization can do this." });
    expect(await removeFairnessFieldAction(FIELD)).toEqual({ error: "Only an owner of your organization can do this." });
    expect(add).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("add a field for the owner's organization and record it by name only", async () => {
    add.mockResolvedValue({ ok: true, id: FIELD });
    expect(await addFairnessFieldAction({}, form({ name: " Age  band ", choices: "Under 30\n30+", orgId: "org-b" }))).toMatchObject({ ok: true });
    expect(add).toHaveBeenCalledWith(DB, "org-a", { name: " Age  band ", choices: "Under 30\n30+" });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "fairness_field_added", { text: "Age band" });
    add.mockResolvedValue({ ok: false, reason: "too-many" });
    expect((await addFairnessFieldAction({}, form({ name: "X", choices: "A\nB" }))).error).toMatch(/up to 3/);
    add.mockResolvedValue({ ok: false, errors: { choices: "Add at least two choices, one per line." } });
    expect(await addFairnessFieldAction({}, form({ name: "X", choices: "A" }))).toEqual({
      fieldErrors: { choices: "Add at least two choices, one per line." },
      values: { name: "X", choices: "A" },
    });
  });

  it("change choices and remove a field, saying how many values went", async () => {
    update.mockResolvedValue({ ok: true, id: FIELD, name: "Gender", cleared: 0 });
    expect(await updateFairnessChoicesAction(FIELD, {}, form({ choices: "A\nB" }))).toEqual({ ok: true, message: "Choices saved." });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "fairness_field_changed", { text: "Gender" });
    update.mockResolvedValue({ ok: true, id: FIELD, name: "Gender", cleared: 2 });
    expect((await updateFairnessChoicesAction(FIELD, {}, form({ choices: "A\nB" }))).message).toBe("Choices saved. 2 values were cleared.");
    expect(update).toHaveBeenCalledWith(DB, "org-a", FIELD, "A\nB");
    expect((await updateFairnessChoicesAction("x", {}, form({ choices: "A\nB" }))).error).toMatch(/no longer exists/);
    remove.mockResolvedValue({ name: "Gender", values: 4 });
    expect(await removeFairnessFieldAction(FIELD)).toEqual({ message: "Gender removed, with 4 values." });
    expect(remove).toHaveBeenCalledWith(DB, "org-a", FIELD);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "fairness_field_removed", { text: "Gender" });
    remove.mockResolvedValue(null);
    expect((await removeFairnessFieldAction(FIELD)).error).toMatch(/no longer exists/);
  });
});
