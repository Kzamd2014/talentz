// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { pageOf } from "@/lib/paging";
import { ListFinder, ListPages, ListRange, TeamFilter } from "./list-finder";

vi.mock("next/form", () => ({ default: ({ action, children, scroll, ...rest }: { action: string; scroll?: boolean; children: React.ReactNode }) => <form action={action} data-scroll={scroll} {...rest}>{children}</form> }));
afterEach(cleanup);

const show = (query: Record<string, string>, count = 250) => {
  const list = pageOf(Array.from({ length: count }, (_, i) => `Person ${i + 1}`), query, 100, (p) => [p]);
  const at = { list, path: "/people", keep: { team: "t1", notes: null } };
  return render(
    <>
      <ListFinder {...at} label="Find people" />
      <ListRange list={list} />
      <ListPages {...at} label="Pages of people" />
    </>,
  );
};
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

it("adds nothing to a list that fits on one page", () => {
  show({}, 100);
  expect(screen.queryByRole("search")).toBeNull();
  expect(screen.queryByTestId("list-range")).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("says where you are, keeps the search and the team, and moves focus to where it says so", async () => {
  show({ find: "person", page: "2" });
  expect(screen.getByTestId("list-range").textContent).toBe("Showing 101 to 200 of 250 people for “person”.");
  expect(href("Previous page")).toBe("/people?team=t1&find=person&page=1");
  expect(href("Next page")).toBe("/people?team=t1&find=person&page=3");
  expect(href("Clear search")).toBe("/people?team=t1&page=1");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("list-range")));
});

it("says so when nobody is found, and still offers the search", () => {
  show({ find: "zzz" });
  expect(screen.getByTestId("list-range").textContent).toBe("No people found for “zzz”.");
  expect(screen.getByLabelText("Find people")).toBeTruthy();
});

it("moves focus after an emptied search too", async () => {
  show({ find: "" });
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("list-range")));
});

it("offers links for a few teams and a menu for many", () => {
  const teams = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `t${i}`, name: `Team ${i}` }));
  const { rerender } = render(<TeamFilter teams={teams(3)} chosen="t1" path="/r" keep={{ notes: "1" }} />);
  expect(screen.getByRole("link", { name: "Team 1" }).getAttribute("aria-current")).toBe("page");
  expect(href("Team 2")).toBe("/r?notes=1&team=t2");
  rerender(<TeamFilter teams={teams(31)} chosen="t1" path="/r" />);
  expect((screen.getByLabelText("Team") as HTMLSelectElement).value).toBe("t1");
  rerender(<TeamFilter teams={teams(1)} chosen={null} path="/r" />);
  expect(screen.queryByLabelText("Team")).toBeNull();
});
