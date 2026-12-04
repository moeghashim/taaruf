import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'.',testMatch:'boundaries.spec.ts',use:{headless:true,channel:'chrome'},timeout:30000,outputDir:'~/.no-mistakes/evidence/01M8ZM09X7DK9PW5T5446CZSQN/boundaries',reporter:[['list'],['json',{outputFile:'~/.no-mistakes/evidence/01M8ZM09X7DK9PW5T5446CZSQN/boundaries-results.json'}]],workers:1});
