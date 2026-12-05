import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "workbench-priority8070.spec.ts",
  workers: 1,
  outputDir: "test-results/priority8070-crossbrowser",
  reporter: [["list"], ["json", { outputFile: "test-results/priority8070-crossbrowser.json" }]],
  use: { baseURL: "http://127.0.0.1:3807", serviceWorkers: "block", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "chromium-layout-touch", grep: /stable priority/, use: { browserName: "chromium", hasTouch: true } },
    ...(["chromium", "firefox", "webkit"] as const).map(browserName => ({
      name: browserName + "-native-keyboard",
      use: { browserName },
    })),
  ],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3807",
    url: "http://127.0.0.1:3807/admin",
    timeout: 120000,
    env: {
      ADMIN_PASSWORD: "synthetic-workbench",
      ADMIN_TOKEN_SALT: "synthetic-salt",
      NEXT_PUBLIC_CONVEX_URL: "https://synthetic.invalid",
    },
  },
});
