import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:"./e2e",testMatch:"profile8074.spec.ts",use:{baseURL:process.env.PROFILE8074_BASE_URL??"http://localhost:38074",headless:true,channel:"chrome"},outputDir:"./privateops/browser8074",workers:1});
