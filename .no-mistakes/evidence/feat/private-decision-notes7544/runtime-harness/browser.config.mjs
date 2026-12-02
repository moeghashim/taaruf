import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'../../e2e',testMatch:'private-decision-notes7544.spec.ts',workers:2,timeout:60000,outputDir:'~/.no-mistakes/evidence/01M8W3ZARXGMY54PCY12BVYHM3/browser',reporter:[['list']],use:{headless:true}});
