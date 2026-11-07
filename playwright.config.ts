import { defineConfig } from "@playwright/test";
import { urls } from "./e2e/support/ports";

const viewports = [
  { name: "phone", width: 375, height: 812 },
  { name: "desktop", width: 1280, height: 800 },
];

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/support/stack.ts",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: urls.web,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Every flow runs at both sizes. The step-up flow signs in as the one seeded super admin, so its two runs take turns
  // (side by side they would read each other's emailed codes).
  projects: viewports.flatMap((v, i) => {
    const use = { viewport: { width: v.width, height: v.height }, isMobile: v.width < 500, hasTouch: v.width < 500 };
    return [
      { name: v.name, testIgnore: "**/step-up.spec.ts", use },
      { name: `${v.name}-admin`, testMatch: "**/step-up.spec.ts", dependencies: i > 0 ? [`${viewports[i - 1].name}-admin`] : [], use },
    ];
  }),
});
