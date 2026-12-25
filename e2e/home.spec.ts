import { expect, test } from "@playwright/test";

test("home page loads and shows the product name", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Talentz");
  await expect(
    page.getByRole("heading", { level: 1, name: "Talentz" }),
  ).toBeVisible();
});

test("home page can be reached with the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Help", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("the play card opens the tour in a centered pop-up that Escape closes", async ({ page }) => {
  await page.goto("/");
  const card = page.getByTestId("tour-card");
  await card.click();
  const dialog = page.getByRole("dialog", { name: "Take the tour" });
  await expect(dialog).toBeVisible();
  const video = page.getByTestId("tour-dialog-video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  // Once it has grown, the player sits in the middle of the screen.
  const viewport = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = (await video.boundingBox())!;
      return Math.abs(box.x + box.width / 2 - viewport.width / 2) < 4 && box.width > 600;
    })
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(card).toBeFocused();
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
});

test("the tour pop-up shrinks back into the card when the video ends", async ({ page }) => {
  await page.goto("/");
  const card = page.getByTestId("tour-card");
  await card.click();
  const dialog = page.getByRole("dialog", { name: "Take the tour" });
  await expect(dialog).toBeVisible();
  const video = page.getByTestId("tour-dialog-video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = Math.max(0, v.duration - 0.3);
  });
  await expect(dialog).toBeHidden({ timeout: 5000 });
  await expect(card).toBeFocused();
});
