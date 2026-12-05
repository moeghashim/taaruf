import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "workbench-priority8070.spec.ts",
  workers: 1,
  outputDir: "test-results/priority8070",
  use: { baseURL: "http://127.0.0.1:3807", serviceWorkers: "block" },
  projects: [
    { name: "chromium-layout-touch", use: { browserName: "chromium", hasTouch: true } },
    { name: "firefox-native-keyboard", use: { browserName: "firefox" } },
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
