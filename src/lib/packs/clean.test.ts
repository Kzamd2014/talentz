import { describe, expect, it } from "vitest";
import { cleanTemplate, type OrgDetails } from "./clean";
import type { PackTemplate } from "./format";

const org: OrgDetails = { orgName: "Acme Rail", names: ["Kim Lee", "Grace O'Neil", "Cher"], groups: ["Operations"], hideNames: false };
const make = (...statements: string[]): PackTemplate => ({
  name: "Check for Acme Rail",
  description: "",
  kind: "pulse",
  license: "Based on Kim Lee's scale, https://example.org",
  content: { audience: "team", competencies: [{ name: "One", items: statements.map((text) => ({ text })), suggestions: ["Ask kim lee."] }], commentQuestions: [] },
});
const statements = (t: PackTemplate) => t.content.competencies[0].items.map((i) => i.text);

describe("taking an organization's details out of a template", () => {
  it("replaces full names, the organization, and contact details everywhere but the license", () => {
    const { template, replaced } = cleanTemplate(
      make("KIM  LEE listens at acme rail.", "Write to kim@acme.test or see https://acme.test/x", "Call +44 20 7946 0958 now", "Grace O'Neil's team meets."),
      org,
    );
    expect(template.name).toBe("Check for our organization");
    expect(statements(template)).toEqual(["[name] listens at our organization.", "Write to [email] or see [link]", "Call [number] now", "[name]'s team meets."]);
    expect(template.content.competencies[0].suggestions).toEqual(["Ask [name]."]);
    expect(template.license).toBe("Based on Kim Lee's scale, https://example.org");
    expect(replaced).toBe(8);
  });

  it("points out first names and team names without changing them", () => {
    const { template, check } = cleanTemplate(make("Grace under pressure is valued.", "Operations hears about changes."), { ...org, orgName: "" });
    expect(statements(template)).toEqual(["Grace under pressure is valued.", "Operations hears about changes."]);
    expect(check[0]).toContain("Grace");
    expect(check[1]).toContain("Operations");
  });

  it("in pseudonymous mode, says the same whether or not a name matches, and never which one is the 360's person", () => {
    const hidden = { ...org, hideNames: true, subject: "Kim Lee" };
    const match = cleanTemplate(make("Robin Kim Grace Alex"), hidden);
    expect(statements(match.template)).toEqual(["Robin Kim Grace Alex"]);
    expect(match.check).toEqual(cleanTemplate(make("Robin Alex"), hidden).check);
    expect(statements(cleanTemplate(make("Kim Lee listens."), hidden).template)).toEqual(["[name] listens."]);
  });

  it("finds email addresses with accented letters", () => {
    expect(statements(cleanTemplate(make("Ask jo.é@acmé.com."), org).template)).toEqual(["Ask [email]."]);
  });

  it("leaves ordinary words and parts of words alone", () => {
    const { template } = cleanTemplate(make("I will change my routine.", "Kimberley Leeds"), { ...org, orgName: "Change", names: ["Will Change", "Kim Lee"] });
    expect(statements(template)).toEqual(["I will change my routine.", "Kimberley Leeds"].map((s) => s.replace("will change", "[name]")));
  });

  it("turns the person a 360 is about back into {name}", () => {
    const { template } = cleanTemplate(make("Kim listens.", "People trust Kim Lee.", "Kimono"), { ...org, subject: "Kim Lee" });
    expect(statements(template)).toEqual(["{name} listens.", "People trust {name}.", "Kimono"]);
  });

  it("copes with an organization that has no names, and with symbols in names", () => {
    const { template, check } = cleanTemplate(make("C++ (UK) is fine."), { orgName: "C++ (UK)", names: [], groups: [], hideNames: false });
    expect(statements(template)).toEqual(["our organization is fine."]);
    expect(check).toEqual([]);
  });
});
