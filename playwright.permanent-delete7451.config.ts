import { defineConfig } from "@playwright/test";
export default defineConfig({
 testDir: "./e2e", testMatch: "permanent-delete7451.spec.ts", workers: 1, timeout: 20_000,
 use: { baseURL: "http://127.0.0.1:37451", headless: true, channel: "chrome", trace: "retain-on-failure" },
 outputDir: "./evidence/permanent-delete7451/browser",
 reporter: [["list"], ["json", { outputFile: "./evidence/permanent-delete7451/browser-results.json" }]],
});
