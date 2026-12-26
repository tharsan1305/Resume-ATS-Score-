import { defineConfig, devices } from "@playwright/test";

// The E2E suite runs the Vite dev server with a placeholder Supabase project.
// Every /api request is intercepted by the tests, so no backend or database is needed.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  // One worker: the first request compiles the Vite dev server, and parallel cold starts time out.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    // Uses the Chrome already installed on this machine. Set PLAYWRIGHT_CHANNEL= to use bundled Chromium instead.
    channel: process.env.PLAYWRIGHT_CHANNEL || (process.env.CI ? undefined : "chrome"),
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    url: "http://127.0.0.1:5173/login",
    reuseExistingServer: !process.env.CI,
    env: {
      VITE_SUPABASE_URL: "https://e2e-test.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "e2e-test-publishable-key",
    },
  },
});
