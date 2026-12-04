import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {ConvexHttpClient} from 'convex/browser';
const origin='http://127.0.0.1:38024',backend='http://127.0.0.1:38114', evidence='~/.no-mistakes/evidence/01M8Z800YM5EKC0TACRTTAT4T1';
const c=new ConvexHttpClient(backend),adminSecret='selected-synthetic';const m=(name,args={})=>c.mutation(name,args),q=(name,args={})=>c.query(name,args);const now=Date.now();
const people=[];
for(const [n,num] of [['Reviewer',10001],['Newcomer',10002]]){const id=await m('syntheticHarness:insert',{table:'registrations',data:{name:'Synthetic '+n,email:n.toLowerCase()+'@example.invalid',publicApplicantNumber:num,age:30,gender:'male',maritalStatus:'single',education:'College',job:'Job',phone:'123',status:'approved',createdAt:now,paymentStatus:'paid',profileCompletionStatus:'completed'}});const token='synthetic-'+n;await m('syntheticHarness:insert',{table:'applicantSessions',data:{registrationId:id,sessionHash:crypto.createHash('sha256').update(token).digest('hex'),createdAt:now,expiresAt:now+3600000}});people.push({id,token});}
const eventId=(await m('events:create',{adminSecret,title:'Integrated local gathering',eventCode:'integrated-local',eventMonth:'2027-01',location:'Disposable synthetic venue',startsAt:now+86400000,endsAt:now+90000000,status:'scheduled',visibility:'selected',selectedApplicantIds:[people[0].id]})).eventId;
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
const context=await browser.newContext();const page=await context.newPage();
await context.route('**/*',route=>{const url=new URL(route.request().url());return [origin,backend].includes(url.origin)?route.continue():route.abort();});
await context.addCookies([{name:'admin_token',value:crypto.createHash('sha256').update('synthetictaaruf-admin-salt').digest('hex'),url:origin}]);
await page.goto(origin+'/admin/events');await page.getByRole('button',{name:/Integrated local gathering/}).click();
const editor=page.locator('form').filter({has:page.getByRole('button',{name:/Confirm (audience changes|additions)/})});
await editor.getByRole('button',{name:'Add #10002 · Synthetic Newcomer',exact:true}).focus();await page.keyboard.press('Enter');await expect(editor.getByRole('region',{name:'Pending audience review'})).toContainText('1 additions');
assert.deepEqual((await q('events:getDetail',{adminSecret,eventId})).selectedApplicantIds,[people[0].id]);
await page.screenshot({path:evidence+'/integrated-admin-review.png',fullPage:true});const before=await q('syntheticHarness:state');
await editor.getByRole('button',{name:'Confirm additions',exact:true}).focus();await page.keyboard.press('Enter');await expect(editor).toContainText('no emails were sent or queued');assert.deepEqual(await q('syntheticHarness:state'),before);assert.deepEqual(new Set((await q('events:getDetail',{adminSecret,eventId})).selectedApplicantIds),new Set(people.map(p=>p.id)));
console.log('Admin browser -> actual Next API -> local Convex: Add remained pending, keyboard confirm applied exact audience, no enrollment/mail/jobs changed');
await context.clearCookies();await context.addCookies([{name:'applicant_session',value:people[1].token,url:origin}]);
await page.setViewportSize({width:390,height:1000});await page.goto(origin+'/me');const banner=page.getByRole('region',{name:'Available events'});await expect(banner).toContainText('Integrated local gathering');assert((await banner.boundingBox()).y<(await page.locator('h1').boundingBox()).y);await expect(page.getByRole('dialog')).toHaveCount(0);
await page.screenshot({path:evidence+'/integrated-portal-mobile.png',fullPage:true});
const li=banner.getByRole('listitem').filter({hasText:'Integrated local gathering'});await li.getByRole('button',{name:'Register',exact:true}).focus();await page.keyboard.press('Enter');await expect(banner).not.toContainText('Integrated local gathering');
const state=await q('syntheticHarness:state');const enrollment=state.enrollments.find(r=>r.eventId===eventId&&r.registrationId===people[1].id);assert(enrollment);console.log(JSON.stringify({scenario:'Real registration from top notice removes notice immediately',enrollment,emailProviderCredentials:'none configured'}));
await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:evidence+'/integrated-registered-desktop.png',fullPage:true});await context.close();
} finally {await browser.close();}
