import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3001";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  // Serial execution: specs share seeded synthetic accounts and the booking
  // fixture mutates/restores local availability. Parallel workers cold-starting
  // against dev servers made concurrent same-account logins time out (Phase 15A.1).
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      command: "pnpm --filter @skillbridge/api dev",
      cwd: "../..",
      url: "http://127.0.0.1:4000/health",
      reuseExistingServer: true,
      timeout: 120_000,
      env: { ...process.env, PORT: "4000" },
    },
    {
      command: "pnpm --filter @skillbridge/web exec next dev --hostname 127.0.0.1 --port 3001",
      cwd: "../..",
      url: baseURL,
      reuseExistingServer: true,
      timeout: 120_000,
      env: { ...process.env, NEXT_PUBLIC_API_URL: "http://127.0.0.1:4000", API_INTERNAL_URL: "http://127.0.0.1:4000" },
    },
  ],
});
