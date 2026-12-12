import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"./e2e",testMatch:"withdrawal7165.spec.ts",use:{baseURL:"http://127.0.0.1:37165",headless:true,channel:"chrome"},outputDir:"./evidence/withdrawal7165",workers:2,reporter:[["list"],["json",{outputFile:"./evidence/withdrawal7165-results.json"}]]});
