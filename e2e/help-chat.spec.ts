import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

async function expectAccessible(page: Page) {
  await expect(async () => {
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  }).toPass({ timeout: 5000 });
}

test("the help chat answers from the guides without an account, and sends nothing typed", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(`${r.url()} ${r.postData() ?? ""}`));
  await page.goto("/help");
  await page.getByRole("button", { name: "Ask Help" }).click();
  const chat = page.getByRole("dialog", { name: "Ask Help" });
  const box = chat.getByRole("textbox", { name: "Your question for Help" });
  await expect(box).toBeFocused();
  await expect(chat.getByRole("button", { name: "Who can see my answers?" })).toBeVisible();
  await expectAccessible(page);

  await box.fill("How do I send a reminder?");
  await box.press("Enter");
  await expect(chat.getByTestId("help-chat-answer")).toContainText("Remind people who haven't answered");
  await expect(box).toBeFocused();
  await expectAccessible(page);
  expect(requests.filter((r) => /reminder/i.test(r) && !/\/help\/|_next/.test(r))).toEqual([]);

  const [guide] = await Promise.all([page.waitForEvent("popup"), chat.getByRole("link", { name: /^Read the whole guide/ }).click()]);
  await expect(guide).toHaveURL(/\/help\/invite-people#remind-people$/);
  await guide.close();

  // On a small phone the chat fits, and Escape puts the reader back where they were.
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expectAccessible(page);
  // Zoomed in to 400%, everything can still be reached.
  await page.setViewportSize({ width: 320, height: 200 });
  await box.scrollIntoViewIfNeeded();
  await expect(box).toBeInViewport({ ratio: 1 });
  await box.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ask Help" })).toBeFocused();
});

test("on the dashboard it knows the page, and stays open from page to page", async ({ page }) => {
  await signUp(page, uniqueEmail("help-chat"), "Help Chat Co");
  await page.goto("/dashboard/changes");
  await page.getByRole("button", { name: "Ask Help" }).click();
  const chat = page.getByRole("dialog", { name: "Ask Help" });
  await chat.getByRole("button", { name: "What can I do on this page?" }).click();
  await expect(chat.getByTestId("help-chat-answer")).toContainText("Set up a change project");
  await expect(chat).toContainText("stays in your browser");
  await expectAccessible(page);

  await chat.getByRole("textbox").fill("What are our lowest scores?");
  await chat.getByRole("textbox").press("Enter");
  await chat.getByTestId("help-chat-none").getByRole("link", { name: "Ask a question" }).click();
  await expect(page).toHaveURL(/\/dashboard\/ask$/);
  await expect(chat.getByTestId("help-chat-turn")).toHaveCount(2);

  // Escape works from the page too, and leaves the reader where they were.
  await page.locator("#ask-question").focus();
  await page.keyboard.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(page.locator("#ask-question")).toBeFocused();

  // On a phone the chat covers the page, so opening a page from it closes it.
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole("button", { name: "Ask Help" }).click();
  await chat.getByTestId("help-chat-answer").getByRole("link", { name: "Start a change project" }).click();
  await expect(page).toHaveURL(/\/dashboard\/changes\/new$/);
  await expect(chat).toHaveCount(0);
});
