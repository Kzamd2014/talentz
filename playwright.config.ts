import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3000);
const baseURL = `http://localhost:${port}`;

// End-to-end tests run against a production build (npm run build first).
// Install the browser once with: npx playwright install chromium
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Tests share one database and inbox, so run them one at a time.
  // Start the app with AUTH_RATE_LIMIT=off so tests can sign in often.
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Optional: point at an already-installed Chromium instead of the
        // one Playwright downloads.
        launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
          ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
          : {},
      },
    },
  ],
  webServer: {
    command: `npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Browser tests share one database; the daily cleanup mustn't run under them.
    // Made-up Google and Microsoft keys show their sign-in buttons; tests stop
    // at the provider's address and never reach it.
    env: {
      RETENTION_SCHEDULE: "off",
      // Stands in for Microsoft's staff directory (see the file).
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=./e2e/fake-directory.mjs`.trim(),
      // Answers for made-up email domains (e2e/fake-dns.ts).
      DNS_SERVERS: "127.0.0.1:5354",
      // The stand-in sign-in service (e2e/fake-service.ts) is on this machine.
      COMPANY_SIGN_IN_ALLOW_PRIVATE: "on",
      GOOGLE_CLIENT_ID: "e2e-google-id",
      GOOGLE_CLIENT_SECRET: "e2e-google-secret",
      MICROSOFT_CLIENT_ID: "e2e-microsoft-id",
      MICROSOFT_CLIENT_SECRET: "e2e-microsoft-secret",
      DIRECTORY_MICROSOFT_CLIENT_ID: "e2e-directory-id",
      DIRECTORY_MICROSOFT_CLIENT_SECRET: "e2e-directory-secret",
      DIRECTORY_MICROSOFT_TENANT_ID: "e2e.onmicrosoft.com",
      DIRECTORY_GOOGLE_CLIENT_ID: "e2e-directory-google-id",
      DIRECTORY_GOOGLE_CLIENT_SECRET: "e2e-directory-google-secret",
    },
  },
});
