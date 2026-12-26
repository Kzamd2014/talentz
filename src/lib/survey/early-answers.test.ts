import { expect, test } from "vitest";
import { earlyAnswers } from "./early-answers";

const items = [
  { id: "a", type: "rating" },
  { id: "b", type: "rating" },
  { id: "r", type: "recommend" },
  { id: "p", type: "choice" },
  { id: "c", type: "comment" },
];

function form(html: string) {
  const el = document.createElement("form");
  el.innerHTML = html;
  return el;
}
const radio = (id: string, value: string, checked = true) => `<input type="radio" name="q-${id}" value="${value}" ${checked ? "checked" : ""}>`;

test("reads answers given before the page was ready, of every kind", () => {
  const el = form(radio("a", "4") + radio("b", "dk") + radio("r", "0") + radio("p", "none") + '<textarea id="q-c">typed early</textarea>');
  expect(earlyAnswers(el, items, {})).toEqual({ a: { rating: 4 }, b: { dontKnow: true }, r: { choice: 0 }, p: { dontKnow: true }, c: { comment: "typed early" } });
});

test("leaves out what the page already knew, and fields that aren't questions", () => {
  const el = form(radio("a", "4") + radio("b", "dk") + radio("r", "0") + radio("x", "1") + radio("p", "1", false) + '<textarea id="q-c">one\ntwo</textarea>');
  expect(earlyAnswers(el, items, { a: { rating: 4 }, b: { dontKnow: true }, r: { choice: 0 }, c: { comment: "one\r\ntwo" } })).toEqual({});
});

test("a changed answer and a cleared comment replace the saved ones", () => {
  const el = form(radio("a", "2") + radio("b", "3") + '<textarea id="q-c"></textarea>');
  expect(earlyAnswers(el, items, { a: { rating: 4 }, b: { dontKnow: true }, c: { comment: "old" } })).toEqual({ a: { rating: 2 }, b: { rating: 3 }, c: { comment: "" } });
});
