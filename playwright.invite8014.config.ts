import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"./e2e",testMatch:"invite8014.spec.ts",use:{baseURL:"http://127.0.0.1:38014",headless:true,channel:"chrome"},outputDir:"./privateops/browser8014",workers:1});
