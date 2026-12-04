import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'../../e2e',testMatch:'matchmaking-layout8090.spec.ts',use:{headless:true,channel:'chrome'},outputDir:'~/.no-mistakes/evidence/01M8ZM09X7DK9PW5T5446CZSQN/browser',reporter:[['list'],['json',{outputFile:'~/.no-mistakes/evidence/01M8ZM09X7DK9PW5T5446CZSQN/results.json'}]],workers:1});
