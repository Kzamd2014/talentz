import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 10_000 });
}

test("rehearse an announcement with no AI key, use the rewrite and run it again", async ({ page }) => {
  await signUp(page, uniqueEmail("rehearsal"), "Rehearsal Co");
  await page.goto("/dashboard/changes/new");
  await page.locator("#change-name").fill("New rota");
  await page.getByLabel("Start date").fill("2027-01-10");
  await page.getByRole("button", { name: "Create change" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New rota" })).toBeVisible();
  await page.getByRole("link", { name: "Rehearse an announcement" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rehearse an announcement");
  await expect(page.getByTestId("rehearsal-privacy")).toContainText("No AI is used here");
  await expectAccessible(page);

  // An empty draft is refused, with focus on the box.
  const draft = page.getByLabel("Your draft announcement");
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.getByText("Paste your draft announcement first.")).toBeVisible();
  await expect(draft).toBeFocused();
  await expect(draft).toHaveAttribute("aria-invalid", "true");

  await page.getByRole("button", { name: "Try a made-up sample" }).click();
  await expect(draft).toBeFocused();
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.getByRole("heading", { name: "How it might land" })).toBeFocused();
  await expect(page.getByTestId("rehearsal-label")).toContainText("not AI and not facts");
  await expect(page.getByTestId("rehearsal-basis")).toContainText("No readiness round has 5 or more responses yet");
  await expect(page.getByTestId("rehearsal-audience")).toHaveCount(1);
  await expect(page.getByTestId("rehearsal-line")).toHaveCount(5);
  await expectAccessible(page);

  // Use the rewrite, then compare with last time.
  await page.getByRole("button", { name: "Use this rewrite as my draft" }).click();
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue(/\[name\] has decided to move/);
  await expect(page.getByTestId("rehearsal-stale")).toBeVisible();
  await page.getByRole("button", { name: "Rehearse again" }).click();
  await expect(page.getByTestId("rehearsal-line-count")).toContainText("Last time: 5 lines.");
  await expect(page.getByTestId("rehearsal-stale")).toHaveCount(0);
  await draft.press("End");
  await draft.pressSequentially(" EDITED");
  await page.getByRole("button", { name: "Swap back to my other version" }).click();
  await expect(draft).toHaveValue(/We are excited to announce/);
  await page.getByRole("button", { name: "Swap back to my other version" }).click();
  await expect(draft).toHaveValue(/EDITED/);

  // Too long: the text stays, with a message instead of a silent cut.
  await draft.fill("a ".repeat(3500));
  await page.getByRole("button", { name: "Rehearse again" }).click();
  await expect(page.getByText("Keep the draft under 6,000 characters.")).toBeVisible();
  await expect(draft).toHaveValue(/^(a ){3500}$/);

  // A long web address wraps on a narrow phone.
  await page.setViewportSize({ width: 320, height: 700 });
  await draft.fill(`This is mandatory, see https://intranet.example.com/${"x".repeat(200)} for the steps.`);
  await page.getByRole("button", { name: "Rehearse again" }).click();
  await expect(page.getByTestId("rehearsal-line")).toContainText("xxxx");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
