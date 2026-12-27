import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, test } from "@playwright/test";

/** Until the page's script has reached the link, a click opens the video file itself, as it does without script. */
const ready = (link: Locator) =>
  expect.poll(() => link.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps")))).toBe(true);

test("home page loads and shows the headline", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Talentz");
  await expect(
    page.getByRole("heading", { level: 1, name: /Find out how your team is really doing/ }),
  ).toBeVisible();
});

test("home page can be reached with the keyboard", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Main" });
  for (const name of ["What it does", "Examples", "Open source", "Help"]) {
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("link", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("Take the tour opens the tour in a centered pop-up that Escape closes", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByRole("link", { name: "Take the tour" });
  await ready(tour);
  await tour.click();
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
  await expect(tour).toBeFocused();
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
});

test("the tour pop-up shrinks back into the button when the video ends", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByRole("link", { name: "Take the tour" });
  await ready(tour);
  await tour.click();
  const dialog = page.getByRole("dialog", { name: "Take the tour" });
  await expect(dialog).toBeVisible();
  const video = page.getByTestId("tour-dialog-video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = Math.max(0, v.duration - 0.3);
  });
  await expect(dialog).toBeHidden({ timeout: 5000 });
  await expect(tour).toBeFocused();
});

test("the home page fits a phone and passes the accessibility check there", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  await expect(page.getByTestId("headline")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
