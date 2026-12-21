import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { codeSurveyUrl, newCode } from "./code";
import { codeSheet, qrSvg, shortEntryAddress } from "./code-sheet";

describe("printable code cards", () => {
  it("make each QR code here, as an SVG of the code's own survey address, with nothing from outside", async () => {
    const code = newCode();
    const svg = await qrSvg(code);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).not.toMatch(/<image|href=|<script|https?:\/\/(?!www\.w3\.org)/);
    // The same matrix as a QR code made directly from the address.
    const direct = await QRCode.toString(codeSurveyUrl(code), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
    expect(svg).toBe(direct);
    expect(codeSurveyUrl(code)).toMatch(new RegExp(`/s/${code}$`));
  });

  it("put the survey name, the short entry address and every code on the sheet", async () => {
    const codes = [newCode(), newCode()];
    const sheet = await codeSheet("Warehouse pulse", codes.map((code) => ({ code, group: "Night" })));
    expect(sheet.surveyName).toBe("Warehouse pulse");
    expect(sheet.entry).toBe(shortEntryAddress());
    expect(sheet.entry).toMatch(/\/code$/);
    expect(sheet.entry).not.toMatch(/^https?:/);
    expect(sheet.cards.map((c) => c.code)).toEqual(codes);
    expect(new Set(sheet.cards.map((c) => c.qr)).size).toBe(2);
  });
});
