import { defineConfig } from "@playwright/test";
import functionalConfig from "./playwright.priority8070.config";

export default defineConfig({
  ...functionalConfig,
  outputDir: "test-results/priority8070-keyboard-diagnostics",
  reporter: [["list"], ["json", { outputFile: "test-results/priority8070-keyboard-diagnostics.json" }]],
  projects: (["chromium", "firefox", "webkit"] as const).map(browserName => ({
    name: browserName + "-native-keyboard",
    use: { browserName },
  })),
});
