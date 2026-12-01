import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e", testMatch: "required-birthday.spec.ts",
  use: { channel: "chrome", baseURL: "http://127.0.0.1:3198" },
  projects: [{ name: "desktop", use: { viewport: { width: 1440, height: 1000 } } }, { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }],
  webServer: { command: "NEXT_PUBLIC_CONVEX_URL=https://synthetic.invalid CONVEX_URL=https://synthetic.invalid npm run dev -- --port 3198", url: "http://127.0.0.1:3198/register", reuseExistingServer: false },
});
