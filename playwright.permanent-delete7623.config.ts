import { defineConfig } from "@playwright/test";
export default defineConfig({
 testDir: "./e2e", testMatch: "permanent-delete7623.spec.ts", workers: 1, timeout: 30_000,
 use: { baseURL: "http://127.0.0.1:37623", headless: true, channel: "chrome", trace: "retain-on-failure" },
 outputDir: "./evidence/delete7623/browser",
 reporter: [["list"], ["json", { outputFile: "./evidence/delete7623/browser-results.json" }]],
});
