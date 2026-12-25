import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssessmentList, ChangeList } from "./lists";

const rows = vi.hoisted(() => ({ assessments: [] as unknown[], changes: [] as unknown[] }));
vi.mock("@/db", () => ({ getDb: () => null }));
vi.mock("@/lib/auth/session", () => ({ requirePractitioner: async () => ({ orgId: "org" }) }));
vi.mock("@/lib/data/assessments", () => ({ listAssessments: async () => rows.assessments }));
vi.mock("@/lib/data/changes", () => ({ listChanges: async () => rows.changes }));

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `Item ${i}`, responses: 0, status: "draft", round: 1, assessments: 0, startDate: "2027-01-01", goLiveDate: null }));

describe("lists on Home", () => {
  beforeEach(() => {
    rows.assessments = many(7);
    rows.changes = many(7);
  });

  it("shows the first six and links to all of them", async () => {
    render(await AssessmentList({ limit: 6 }));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByRole("link", { name: "See all 7 assessments" })).toHaveAttribute("href", "/dashboard/assessments");
  });

  it("does the same for change projects", async () => {
    render(await ChangeList({ limit: 6 }));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByRole("link", { name: "See all 7 change projects" })).toHaveAttribute("href", "/dashboard/changes");
  });

  it("offers no link when everything is already shown", async () => {
    rows.assessments = many(6);
    render(await AssessmentList({ limit: 6 }));
    expect(screen.queryByText(/See all/)).toBeNull();
  });

  it("shows everything on the full list", async () => {
    render(await AssessmentList({}));
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    expect(screen.queryByText(/See all/)).toBeNull();
  });
});
