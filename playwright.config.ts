import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import path from "node:path";

const databaseUrl = process.env.DATABASE_URL ?? "postgres://mtool:mtool@localhost:5432/mtool";
const ownProjects = [/tablet\.spec\.ts/, /tablet-pinch\.spec\.ts/, /visual\.spec\.ts/];

// Runs against the production builds (`pnpm build` first).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A missing baseline fails in CI instead of being written there and passing on the retry.
  updateSnapshots: process.env.CI ? "none" : "missing",
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  // In CI also the first failed attempt keeps its trace, so a test that only fails once can be looked into.
  // Reduced motion: a menu closes at once, so a test that opens the next one right away can't lose it to the
  // focus the closing menu gives back to its button when its animation ends, which on a busy machine can be late.
  use: { trace: process.env.CI ? "retain-on-failure" : "on-first-retry", reducedMotion: "reduce" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: ownProjects },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, testIgnore: ownProjects },
    { name: "webkit", use: { ...devices["Desktop Safari"] }, testIgnore: ownProjects },
    { name: "tablet", use: { ...devices["iPad (gen 7) landscape"] }, testMatch: /tablet\.spec\.ts/ },
    // WebKit has no multi-touch in Playwright, so a pinch is tested on a Chromium tablet.
    { name: "android-tablet", use: { ...devices["Galaxy Tab S4 landscape"] }, testMatch: /tablet-pinch\.spec\.ts/ },
    // Fonts render differently per system, so the baselines exist per platform: darwin made locally, linux by CI.
    { name: "visual", use: { ...devices["Desktop Chrome"] }, testMatch: /visual\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "pnpm --filter @mtool/api start",
      // A 404 here means a server without the dev mailbox (e.g. `pnpm dev`), which Playwright then refuses to reuse.
      url: "http://localhost:3000/api/dev/mails",
      env: {
        DATABASE_URL: databaseUrl,
        LOG_LEVEL: "warn",
        // The e2e tests read the verification and reset links from here.
        DEV_MAILBOX: "true",
        MEDIA_DIR: path.join(tmpdir(), "mtool-e2e-media"),
      },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm --filter @mtool/admin preview",
      url: "http://localhost:5173",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm --filter @mtool/participant preview",
      url: "http://localhost:5174",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
