import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectNoAxeViolations(page: import("@playwright/test").Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  }).toPass();
}

// Saving an address never posts anything, so no Slack workspace is needed here.
test("set up a Slack channel, turn on team reminders for a survey and preview them", async ({ page }) => {
  await signUp(page, uniqueEmail("channels"), "Channel Co");
  await page.goto("/dashboard/settings");
  const section = page.getByRole("region", { name: "Slack or Teams reminders (optional)" });
  await section.getByRole("radio", { name: "Slack" }).check();

  // A wrong address is refused, kept in the field and focused.
  await section.getByLabel("Team channel webhook address (optional)").fill("https://evil.example/hook");
  await section.getByRole("button", { name: "Save Slack or Teams settings" }).click();
  await expect(section.getByTestId("channel-saved")).toHaveText("Not saved. Check the highlighted fields.");
  await expect(page.locator("#channel-team")).toBeFocused();
  await expect(page.locator("#channel-team")).toHaveValue("https://evil.example/hook");
  await expect(page.locator("#channel-team")).toHaveAttribute("aria-invalid", "true");
  await expect(section.getByRole("radio", { name: "Slack" })).toBeChecked();
  await expectNoAxeViolations(page);

  await page.locator("#channel-team").fill("https://hooks.slack.com/services/T000/B000/e2esecretabcd");
  await section.getByRole("button", { name: "Save Slack or Teams settings" }).click();
  await expect(section.getByTestId("channel-saved")).toContainText("stored encrypted");
  await page.reload();
  await expect(page.locator("#channel-team-hint")).toContainText("Saved: hooks.slack.com/…abcd");
  await expect(page.getByText("e2esecret")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send a test message to the team channel" })).toBeVisible();

  await page.goto("/dashboard/assessments/new");
  await page.getByRole("radio", { name: /Engagement pulse/ }).check();
  await page.getByLabel("Assessment name").fill("Depot pulse");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/questions$/);
  await page.getByRole("link", { name: "People and links" }).click();
  await expect(page).toHaveURL(/\/people$/);
  const panel = page.getByTestId("channel-panel");
  await panel.getByLabel("Also remind in the team channel").check();
  await panel.getByRole("button", { name: "Preview the messages" }).click();
  const preview = page.getByTestId("channel-preview");
  await expect(preview).toContainText('Channel Co would like your views: "Depot pulse" is now open.');
  await expect(preview).toContainText("the code on your card");
  await expect(preview).not.toContainText("http");
  await expectNoAxeViolations(page);

  // The choice is saved.
  await page.reload();
  await expect(page.getByTestId("channel-panel").getByLabel("Also remind in the team channel")).toBeChecked();
});
