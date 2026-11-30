import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:".",testMatch:"information.spec.ts",timeout:90000,workers:1,use:{headless:true},outputDir:"~/.no-mistakes/evidence/01M8PKP6GNJTRZGHRY45RKC63Q/browser",reporter:[["list"],["json",{outputFile:"~/.no-mistakes/evidence/01M8PKP6GNJTRZGHRY45RKC63Q/results.json"}]]});
