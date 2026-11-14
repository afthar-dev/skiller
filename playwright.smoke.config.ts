import { defineConfig } from "@playwright/test";

/**
 * `E2E_BASE_URL=https://staging.example.com pnpm smoke`: a few read-only checks against a deployed site. No stack, no seeding, no accounts.
 * Add `E2E_EXPECT_INDEXABLE=1` for production, which must be open to search engines; staging must not be.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/smoke.spec.ts",
  grep: /@smoke/,
  fullyParallel: true,
  workers: 2,
  retries: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL },
});
