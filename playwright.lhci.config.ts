import { defineConfig } from "@playwright/test";
import { urls } from "./e2e/support/ports";

/** `pnpm lhci`: the e2e stack (production build, real API, seeded database) with one spec that runs Lighthouse CI against it. */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/lighthouse.spec.ts",
  globalSetup: "./e2e/support/stack.ts",
  workers: 1,
  retries: 0,
  timeout: 15 * 60_000,
  reporter: [["list"]],
  use: { baseURL: urls.web },
});
