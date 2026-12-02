import { defineConfig } from "@playwright/test";
export default defineConfig({
 testDir: "./e2e", testMatch: "withdrawal-ribbon7579.spec.ts", workers: 2,
 outputDir: "privateops/withdrawal-ribbon7579/browser", reporter: "list",
 use: { baseURL: "http://127.0.0.1:3759", channel: "chrome", serviceWorkers: "block" },
 webServer: { command: "npm run dev -- --hostname 127.0.0.1 --port 3759", url: "http://127.0.0.1:3759/me", reuseExistingServer: false, timeout: 120000,
 env: { VERCEL_ENV: "preview", PREVIEW_BACKEND_ISOLATED: "false" } }
});
