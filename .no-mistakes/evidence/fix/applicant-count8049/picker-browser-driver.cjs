const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const out = '~/.no-mistakes/evidence/01M8ZCSV68S7JKXBHHY90WCSAQ';
(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  const results = [];
  try {
    const page = await browser.newPage({viewport:{width:1100,height:1000}});
    const blocked = [];
    await page.route('**/*', route => {
      if (new URL(route.request().url()).hostname === '127.0.0.1') return route.continue();
      blocked.push(route.request().url()); return route.abort();
    });
    await page.goto('http://127.0.0.1:3197/count-validation-synthetic');
    const search = page.getByRole('searchbox');
    const status = page.locator('input[type=search]').locator('..').locator('xpath=following-sibling::p[1]');
    const available = page.getByRole('list',{name:'Available applicants'}).getByRole('button');
    for (const [count, expected] of [[1,'1 applicant available'],[2,'2 applicants available'],[30,'30 applicants available'],[31,'Showing 30 of 31 applicants. Refine your search to find an applicant.'],[382,'Showing 30 of 382 applicants. Refine your search to find an applicant.']]) {
      await page.getByLabel('Synthetic applicant count').selectOption(String(count));
      await page.waitForFunction(text => [...document.querySelectorAll('[role=status]')].some(el => el.textContent === text), expected);
      assert.equal(await status.innerText(),expected);
      assert.equal(await available.count(),Math.min(count,30));
      await page.screenshot({path:`${out}/count-${count}.png`,fullPage:true});
      results.push({scenario:`${count} synthetic applicants`,status:await status.innerText(),displayed:await available.count(),result:'pass'});
    }
    await search.fill('  AMINA  ');
    await page.waitForFunction(() => document.body.innerText.includes('2 applicants available'));
    assert.equal(await available.count(),2);
    await available.first().click();
    assert.equal(await status.innerText(),'1 applicant available');
    assert.equal(await available.count(),1);
    assert.equal(await page.getByRole('list',{name:'Selected applicants'}).getByRole('button').count(),1);
    await page.screenshot({path:`${out}/search-selected-exclusion.png`,fullPage:true});
    results.push({scenario:'Search Amina among 382 then select one result',status:await status.innerText(),displayed:await available.count(),result:'pass'});
    await search.fill('#9001');
    assert.equal(await status.innerText(),'1 applicant available');
    await search.fill('synthetic-1');
    assert.equal(await status.innerText(),'Showing 30 of 111 applicants. Refine your search to find an applicant.');
    results.push({scenario:'Search by applicant number and profile ID',numberStatus:'1 applicant available',profileStatus:await status.innerText(),result:'pass'});
    await search.fill('no-such-applicant');
    assert.equal(await status.innerText(),'No unselected applicants match. Try another name or number.');
    assert.equal(await available.count(),0);
    await page.screenshot({path:`${out}/search-empty.png`,fullPage:true});
    await page.getByLabel('Synthetic applicant count').selectOption('0');
    assert.equal(await status.innerText(),'No unselected applicants match. Try another name or number.');
    assert.equal(await available.count(),0);
    results.push({scenario:'Unmatched search and zero synthetic applicants',status:await status.innerText(),displayed:0,result:'pass'});
    fs.writeFileSync(`${out}/picker-live-results.json`,JSON.stringify({surface:'Real EventAudienceFields in local Next.js; synthetic in-memory records only',results,blockedExternalRequests:blocked},null,2));
    console.log(JSON.stringify(results,null,2));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
