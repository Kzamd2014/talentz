import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function noViolations(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass();
}

test("a survey can be set to repeat, changed and stopped", async ({ page }) => {
  await signUp(page, uniqueEmail("pulse"), "Pulse Co");
  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /New joiner survey/ }).check();
  await page.getByLabel("Assessment name").fill("Team pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  const base = page.url().replace(/\/questions$/, "");

  await page.goto(base);
  // An ongoing survey already stays open, so there is nothing to repeat.
  await expect(page.getByRole("radio", { name: "Keep it open as people come and go" })).toBeChecked();
  await expect(page.getByRole("heading", { name: "Repeat this survey" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Ask everyone once" }).check();
  await expect(page.getByTestId("ongoing-saved")).toHaveText("Saved.");

  await page.goto(`${base}/people`);
  await page.getByLabel("Paste email addresses").fill("ada@pulse.test\nbo@pulse.test");
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toHaveText("Added 2 people.");
  await page.goto(base);
  await page.locator("section", { has: page.locator("#status-heading") }).getByRole("button", { name: "Open for answers" }).click();
  await expect(page.getByTestId("status-text")).toContainText("Open.");

  // A bad date is explained and keeps what was chosen.
  await page.getByRole("button", { name: "Set up repeating" }).click();
  await expect(page.getByLabel("How often")).toBeFocused();
  await page.getByLabel("How often").selectOption("1");
  await page.getByLabel("Next round opens on").fill("2020-01-01");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Choose a day after today.")).toBeVisible();
  await expect(page.getByLabel("Next round opens on")).toBeFocused();
  await expect(page.getByLabel("How often")).toHaveValue("1");
  await noViolations(page);

  // Cancelled and opened again, the old error is gone.
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Set up repeating" }).click();
  await expect(page.getByLabel("How often")).toBeFocused();
  await expect(page.getByText("Choose a day after today.")).toHaveCount(0);
  await page.getByLabel("How often").selectOption("1");

  const day = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Next round opens on").fill(day);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("schedule-next")).toContainText("Round 2 opens by itself on");
  await expect(page.getByRole("heading", { name: "Repeat this survey" })).toBeFocused();

  await expect(page.getByRole("heading", { name: "Run it again" })).toHaveCount(0);

  // The next round: the same people, and nothing to open by hand.
  await page.getByRole("link", { name: "Go to round 2" }).click();
  await expect(page.getByTestId("round-text")).toContainText("Round 2");
  await expect(page.getByTestId("schedule-summary")).toContainText("every month, with the same list of people");
  await expect(page.getByRole("button", { name: "Open for answers" })).toHaveCount(0);
  // The first round's people were told their address was for that survey only, so the list starts empty.
  await expect(page.getByRole("heading", { name: "Add the people you want to ask" })).toBeVisible();
  const second = page.url();
  await page.goto(`${second}/people`);
  await page.getByLabel("Paste email addresses").fill("ada@pulse.test\nbo@pulse.test");
  await page.getByRole("button", { name: "Add people" }).click();
  await expect(page.getByTestId("add-summary")).toHaveText("Added 2 people.");
  await page.goto(`${second}/preview`);
  await page.getByRole("link", { name: "Read the privacy notice" }).click();
  await expect(page.getByText("your address is also kept to send you the next one")).toBeVisible();
  await page.goto(second);
  await expect(page.getByRole("heading", { name: /Check the list before/ })).toBeVisible();
  await noViolations(page);
  await page.screenshot({ path: "test-results/schedule.png", fullPage: true });

  // The page before this one stays in the background, so look only at the one shown.
  const panel = page.getByRole("region", { name: "Repeat this survey" });
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByLabel("Stays open for").selectOption("7");
  await page.getByRole("radio", { name: /A new list each time/ }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("schedule-summary")).toContainText("for 1 week");
  await expect(page.getByTestId("schedule-summary")).toContainText("with a new list");
  await expect(page.getByRole("heading", { name: "Repeat this survey" })).toBeFocused();
  await expect(panel.getByTestId("schedule-message")).toHaveText("Saved.");

  await page.getByRole("button", { name: "Stop repeating…" }).click();
  await expect(page.getByRole("button", { name: "Stop repeating", exact: true })).toBeFocused();
  await noViolations(page);
  await page.getByRole("button", { name: "Stop repeating", exact: true }).click();
  await expect(panel.getByTestId("schedule-message")).toContainText("ordinary draft");
  await expect(page.getByTestId("schedule-summary")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Repeat this survey" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Open for answers" })).toBeVisible();
  await noViolations(page);
});
