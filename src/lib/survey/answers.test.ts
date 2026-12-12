import { describe, expect, it } from "vitest";
import { cleanAnswers, COMMENT_MAX, missingRatings, type SurveyItem } from "./answers";

const items: SurveyItem[] = [
  { id: "r1", type: "rating", text: "A", allowDontKnow: true },
  { id: "r2", type: "rating", text: "B", allowDontKnow: false },
  { id: "c1", type: "comment", text: "C", allowDontKnow: false },
];

describe("cleanAnswers", () => {
  it("keeps valid ratings, Don't know and comments", () => {
    expect(
      cleanAnswers(items, { r1: { dontKnow: true }, r2: { rating: 4 }, c1: { comment: "  Good  " } }),
    ).toEqual([
      { itemId: "r1", rating: null, dontKnow: true, comment: null },
      { itemId: "r2", rating: 4, dontKnow: false, comment: null },
      { itemId: "c1", rating: null, dontKnow: false, comment: "Good" },
    ]);
  });

  it("drops ratings outside 1-5, Don't know where it isn't offered, and unknown questions", () => {
    expect(cleanAnswers(items, { r1: { rating: 6 }, r2: { dontKnow: true }, other: { rating: 3 } })).toEqual([]);
    expect(cleanAnswers(items, { r1: { rating: 2.5 } })).toEqual([]);
    expect(cleanAnswers(items, "nonsense")).toEqual([]);
  });

  it("drops empty comments and trims long ones", () => {
    expect(cleanAnswers(items, { c1: { comment: "   " } })).toEqual([]);
    const long = cleanAnswers(items, { c1: { comment: "x".repeat(COMMENT_MAX + 10) } });
    expect(long[0].comment).toHaveLength(COMMENT_MAX);
  });
});

describe("missingRatings", () => {
  it("lists rating statements without an answer; comments are optional", () => {
    const answers = cleanAnswers(items, { r1: { rating: 3 } });
    expect(missingRatings(items, answers).map((i) => i.id)).toEqual(["r2"]);
  });
});
