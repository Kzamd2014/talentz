import { describe, expect, it } from "vitest";
import { nextStep, type NextStepInput } from "./next-step";

const base: NextStepInput = { status: "draft", invited: 0, sent: 0, responses: 0, floor: 5, readiness: false };

describe("nextStep", () => {
  it("never says how many answers an ongoing survey is waiting for, or suggests a reminder or reopening", () => {
    for (const status of ["draft", "open", "closed"] as const) {
      const s = nextStep({ ...base, ongoing: true, status, invited: 3, sent: 3 });
      expect(JSON.stringify(s)).not.toMatch(/reminder|Reopen|of 5|more (is|are) needed/);
    }
    expect(nextStep({ ...base, ongoing: true, status: "open", invited: 1, sent: 0 }).title).toBe("Send links to 1 person");
    expect(nextStep({ ...base, ongoing: true, status: "open", responses: 6 }).title).toBe("Read the results so far");
  });

  it("asks to check the list of a round that opens by itself, never to open it by hand", () => {
    const empty = nextStep({ ...base, opensOn: "March 1, 2027" });
    expect(empty.title).toBe("Add the people you want to ask");
    expect(empty.text).toContain("only if there are people");
    const ready = nextStep({ ...base, opensOn: "March 1, 2027", invited: 9 });
    expect(ready.title).toBe("Check the list before March 1, 2027");
    expect(ready.action?.tab).toBe("people");
    expect(JSON.stringify([empty, ready])).not.toContain('"status"');
  });

  it("starts a new draft with adding people, and offers a preview", () => {
    const s = nextStep(base);
    expect(s.title).toBe("Add the people you want to ask");
    expect(s.action?.tab).toBe("people");
    expect(s.secondary?.tab).toBe("preview");
  });

  it("asks to open a draft once people are on the list", () => {
    const s = nextStep({ ...base, invited: 9 });
    expect(s.title).toBe("Open it for answers");
    expect(s.action?.tab).toBe("status");
    expect(s.text).toContain("9 people are on the list");
  });

  it("asks to send links when an open assessment has people without one", () => {
    expect(nextStep({ ...base, status: "open", invited: 9, sent: 4 }).title).toBe("Send links to 5 people");
  });

  it("waits below the floor, offering a reminder only when someone hasn't answered", () => {
    const waiting = nextStep({ ...base, status: "open", invited: 9, sent: 9, responses: 3 });
    expect(waiting.title).toBe("Waiting for answers: 3 of 5 needed");
    expect(waiting.action?.label).toBe("Send a reminder");
    const allAnswered = nextStep({ ...base, status: "open", invited: 3, sent: 3, responses: 3 });
    expect(allAnswered.action).toBeUndefined();
  });

  it("points to results, or readiness for a change, once the floor is reached", () => {
    expect(nextStep({ ...base, status: "open", invited: 9, sent: 9, responses: 7 }).action?.tab).toBe("results");
    expect(nextStep({ ...base, status: "open", responses: 11, readiness: true }).action?.tab).toBe("readiness");
  });

  it("points a closed assessment to the action plan, or to reopening if too few answered", () => {
    expect(nextStep({ ...base, status: "closed", responses: 7 }).action?.tab).toBe("plan");
    expect(nextStep({ ...base, status: "closed", responses: 2 }).title).toBe("Not enough answers for results");
  });
});
