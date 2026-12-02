import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'../e2e',testMatch:'private-decision-notes7544.spec.ts',outputDir:'~/.no-mistakes/evidence/01M8VRCQGZFNYXY9M0DBZTFNC3/browser',workers:2,reporter:[['list'],['json',{outputFile:'~/.no-mistakes/evidence/01M8VRCQGZFNYXY9M0DBZTFNC3/browser-results.json'}]],use:{headless:true}});
