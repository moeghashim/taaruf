import {test,expect} from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
const ui=JSON.parse(fs.readFileSync('.phase-test/ui.json','utf8'));
const evidence='~/.no-mistakes/evidence/01M8VJ0K6J5DVX66GJ7AKHYZYR';
for(const width of [1440,390])test('real local admin workflow categories and diagnostics '+width,async({page,context})=>{
 await page.setViewportSize({width,height:1000});
 await context.addCookies([{name:'admin_token',value:crypto.createHash('sha256').update('synthetic-workbenchsynthetic-salt').digest('hex'),url:'http://127.0.0.1:3852'}]);
 await page.routeWebSocket('**/*',s=>s.close());
 const responses:unknown[]=[];let mutations=0;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:3852')return route.abort();
  if(url.pathname.startsWith('/api/')){
   if(url.pathname!=='/api/admin/bridge')return route.abort();
   const body=route.request().postDataJSON();if(body.kind!=='query'){mutations++;return route.abort();}
  }
  return route.continue();
 });
 page.on('response',async r=>{if(r.url().endsWith('/api/admin/bridge'))responses.push({status:r.status(),request:r.request().postDataJSON(),response:await r.json()});});
 await page.goto('/admin/workbench');
 const region=page.getByRole('region',{name:'Interests',exact:true});
 const filter=region.getByLabel('Interests status');const select=region.getByLabel('Select interest',{exact:true});
 await expect(select.locator('option')).toHaveCount(9);
 for(const [category,label,count] of [['active','Active',3],['new','New',1],['deferred','Deferred',1],['paused','Paused',1],['closed','Closed',1],['blocked_by_active_match','Blocked by active match',1]] as const){
  await expect(filter.locator(`option[value="${category}"]`)).toHaveText(`${label} (${count})`);
  await filter.selectOption(category);await expect(select.locator('option')).toHaveCount(count+1);
 }
 await expect(filter.locator('option[value="queued"]')).toHaveCount(0);
 await filter.selectOption('active');
 for(const key of ['maleActive','femaleActive']){
  await expect(select.locator(`option[value="${ui[key].interest}"]`)).toContainText('Active |');
  await select.selectOption(ui[key].interest);await expect(region.getByRole('heading',{level:3,name:/^Evaluating interest/})).toContainText('Active |');
  await expect(region.getByRole('heading',{level:3,name:/^Evaluating interest/})).toContainText('Waiting on both');
 }
 await select.selectOption(ui.profile.interest);
 await expect(select.locator('option:checked')).toContainText('brother #215 is not approved');
 await expect(region.getByRole('heading',{level:3,name:/^Evaluating interest/})).toContainText('brother #215 is not approved');
 await expect(region.getByRole('heading',{level:3,name:/^Evaluating interest/})).toContainText('Waiting on both');
 await region.getByRole('heading',{level:3,name:/^Evaluating interest/}).scrollIntoViewIfNeeded();
 await page.screenshot({path:`${evidence}/profile-blocker-${width}.png`,fullPage:true});
 await filter.selectOption('paused');await select.selectOption(ui.paused.interest);
 await expect(select.locator('option:checked')).toContainText('Paused | Paused');
 await expect(select.locator('option:checked')).not.toContainText('Contacts released');
 await expect(region.getByRole('heading',{level:3,name:/^Evaluating interest/})).toContainText('Paused | Paused');
 await region.getByRole('heading',{level:3,name:/^Evaluating interest/}).scrollIntoViewIfNeeded();
 await page.screenshot({path:`${evidence}/paused-${width}.png`,fullPage:true});
 await filter.selectOption('blocked_by_active_match');await select.selectOption(ui.blocked.interest);
 await expect(region.getByText('Review stage: Waiting on both — Final approval: brother #215 and sister #216',{exact:true})).toBeVisible();
 await expect(region.getByRole('button',{name:'Close interest',exact:true})).toBeVisible();
 await page.screenshot({path:`${evidence}/blocked-${width}.png`,fullPage:true});
 await page.getByLabel('Filter workbench by event').selectOption(ui.blocked.event);
 await expect(filter.locator('option:checked')).toHaveText('Blocked by active match (1)');
 await page.getByLabel('Filter workbench by event').selectOption('matchmaker');
 await expect(filter.locator('option:checked')).toHaveText('Blocked by active match (0)');await expect(select.locator('option')).toHaveCount(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(mutations).toBe(0);
 await fs.promises.writeFile(`${evidence}/browser-responses-${width}.json`,JSON.stringify(responses,null,2));
});
