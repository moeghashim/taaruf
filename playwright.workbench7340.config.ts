import { defineConfig } from "@playwright/test";
import path from "node:path";
export default defineConfig({ testDir: "./e2e", testMatch: "workbench7340.spec.ts", workers: 1, outputDir: path.join(__dirname, "test-results/workbench7340"), use: { channel: "chrome", baseURL: "http://127.0.0.1:3148", serviceWorkers: "block" }, webServer: { command: "npm run dev -- --hostname 127.0.0.1 --port 3148", url: "http://127.0.0.1:3148/admin", timeout: 120000, env: { ADMIN_PASSWORD: "synthetic-workbench", ADMIN_TOKEN_SALT: "synthetic-salt", NEXT_PUBLIC_CONVEX_URL: "https://synthetic.invalid" } } });
