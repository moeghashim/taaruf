const { chromium, expect }=require('@playwright/test');
const {ConvexHttpClient}=require('convex/browser');
const crypto=require('node:crypto'),fs=require('node:fs');
const c=new ConvexHttpClient('http://127.0.0.1:4759');
const out='~/.no-mistakes/evidence/01M8W52QRTHNPDGCZ657AQ8S9E';
const results=[];
async function seed(gender='male',count=3){
 const token=crypto.randomBytes(24).toString('hex'),tokenHash=crypto.createHash('sha256').update(token).digest('hex');
 const f=await c.mutation('gateFixture7579:seed',{gender,tokenHash});
 const ids=[]; for(let i=1;i<=count;i++) ids.push((await c.mutation('applicantInterests:submitInterestNumber',{sessionHash:tokenHash,expectedEventId:f.event,applicantNumber:f.base+i,photoConsent:'no'})).interestId);
 return {...f,token,tokenHash,ids};
}
async function snap(f){return c.query('gateFixture7579:inspect',{owner:f.people[0]});}
async function dashboard(f){return c.query('applicantInterests:getDashboard',{sessionHash:f.tokenHash});}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
 for(const gender of ['male','female']) for(const width of [390,1440]){
 const f=await seed(gender),context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();
 await context.addCookies([{name:'applicant_session',value:f.token,url:'http://127.0.0.1:3759'}]);
 let posts=0; page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/applicant/interests'))posts++;});
 page.on('dialog',d=>d.accept());
 await page.goto('http://127.0.0.1:3759/me?connection='+f.ids[0]+'#applicant-interests');
 const ribbon=page.getByTestId('withdrawal-ribbon');await expect(ribbon).toHaveCount(0); await expect(page.getByTestId('event-withdrawal-budget')).toHaveCount(0);
 const before=await dashboard(f); expect(before.interestSubmissions.map(x=>x.interestId)).toContain(f.ids[0]);
 for(let i=0;i<2;i++){
 if(i) await page.evaluate(id=>{history.pushState({},'', '/me?connection='+id+'#applicant-interests');dispatchEvent(new PopStateEvent('popstate'));},f.ids[i]);
 await page.getByRole('button',{name:'Withdraw',exact:true}).click();
 await expect(ribbon).toContainText(`${i+1} of 3 used · ${2-i} remaining`);await expect(ribbon).toContainText('Your interest slot has been returned');
 }
 const after=await dashboard(f),state=await snap(f);expect(after.eventWithdrawalCount).toBe(2);expect(after.interestSubmissions).toHaveLength(1);expect(state.interests.filter(x=>x.slotReturnedAt!==undefined)).toHaveLength(2);expect(state.notes).toHaveLength(0);expect(posts).toBe(2);
 await expect(page.getByRole('dialog')).toHaveCount(0);
 const visual=await ribbon.evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,color:s.color,live:el.parentElement.getAttribute('aria-live'),overflow:document.documentElement.scrollWidth>innerWidth};});
 expect(visual.background).toBe('rgb(251, 240, 218)');expect(visual.live).toBe('polite');expect(visual.overflow).toBe(false);
 await ribbon.scrollIntoViewIfNeeded();await page.screenshot({path:out+`/live-${gender}-${width}.png`,fullPage:true});
 await page.reload();await expect(page.getByText('Submit Interest',{exact:true})).toBeVisible();await expect(ribbon).toHaveCount(0);
 console.log('Completed check');results.push({name:`${gender} ${width}: real API repeated withdrawal, updated count/refund, no reason, reload`,before,after,state,visual});await context.close();
 }
 // Cancel, backend refusal, and retry use actual routes and persisted state.
 {
 const f=await seed(),context=await browser.newContext(),page=await context.newPage();await context.addCookies([{name:'applicant_session',value:f.token,url:'http://127.0.0.1:3759'}]);
 await page.goto('http://127.0.0.1:3759/me?connection='+f.ids[0]);
 page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Withdraw',exact:true}).click();expect((await dashboard(f)).eventWithdrawalCount).toBe(0);await expect(page.getByTestId('withdrawal-ribbon')).toHaveCount(0);
 // Change session to another synthetic applicant without refreshing stale UI: ownership guard must reject.
 const other=await seed('female');await context.addCookies([{name:'applicant_session',value:other.token,url:'http://127.0.0.1:3759'}]);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Withdraw',exact:true}).click();await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByTestId('withdrawal-ribbon')).toHaveCount(0);expect((await snap(f)).counters).toHaveLength(0);
 await c.mutation('gateFixture7579:change',{event:other.event,enabled:false});await c.mutation('gateFixture7579:change',{event:f.event,enabled:true});
 await context.addCookies([{name:'applicant_session',value:f.token,url:'http://127.0.0.1:3759'}]);await page.reload();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Withdraw',exact:true}).click();await expect(page.getByTestId('withdrawal-ribbon')).toContainText('1 of 3');
 console.log('Completed check');results.push({name:'cancel / real ownership failure / retry',state:await snap(f)});await context.close();
 }
 // Actual successful POST followed by an injected transport failure on dashboard GET.
 {
 const f=await seed(),context=await browser.newContext(),page=await context.newPage();await context.addCookies([{name:'applicant_session',value:f.token,url:'http://127.0.0.1:3759'}]);await page.goto('http://127.0.0.1:3759/me?connection='+f.ids[0]);await expect(page.getByRole('button',{name:'Withdraw',exact:true})).toBeVisible();
 await page.route('**/api/applicant/me*',r=>r.abort('failed'));page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Withdraw',exact:true}).click();await expect(page.getByText(/Your decision was saved, but the dashboard/)).toBeVisible();await expect(page.getByTestId('withdrawal-ribbon')).toHaveCount(0);expect((await dashboard(f)).eventWithdrawalCount).toBe(1);console.log('Completed check');results.push({name:'real POST success / GET network failure suppresses receipt',state:await snap(f)});await context.close();
 }
 // Uncharged manual row, account change, event change, and delayed completion.
 for(const mode of ['manual','account','event','race','limit']){
 const f=await seed('male',mode==='manual'?2:3),context=await browser.newContext(),page=await context.newPage();await context.addCookies([{name:'applicant_session',value:f.token,url:'http://127.0.0.1:3759'}]);
 let id=f.ids[0];if(mode==='manual')id=await c.mutation('interests:create',{adminSecret:'synthetic-gate-7579',fromRegistrationId:f.people[0],toRegistrationId:f.people[4],eventId:f.event,source:'admin_entered'});
 if(mode==='limit'){for(const interestId of f.ids)await c.mutation('applicantInterests:withdrawOutbound',{sessionHash:f.tokenHash,interestId}); id=(await c.mutation('applicantInterests:submitInterestNumber',{sessionHash:f.tokenHash,expectedEventId:f.event,applicantNumber:f.base+4,photoConsent:'no'})).interestId;}
 await page.goto('http://127.0.0.1:3759/me?connection='+id);const button=page.getByRole('button',{name:'Withdraw',exact:true}),ribbon=page.getByTestId('withdrawal-ribbon');await expect(button).toBeVisible();
 if(mode==='limit'){
 await expect(button).toBeDisabled();await expect(button).toHaveAccessibleDescription('You’ve reached the withdrawal limit for this event. This interest cannot be withdrawn.');const response=await page.request.post('http://127.0.0.1:3759/api/applicant/interests',{data:{action:'withdraw',interestId:id}});expect(response.status()).toBe(409);expect((await dashboard(f)).eventWithdrawalCount).toBe(3);await expect(ribbon).toHaveCount(0);console.log('Completed check');results.push({name:'real quota enforcement / disabled accessible explanation',response:await response.json(),state:await snap(f)});
 }else{
 let release,held,finished=false,first=true; if(mode==='race'){await page.route('**/api/applicant/events',async r=>{if(!first)return r.continue();first=false;const response=await r.fetch();held=true;await new Promise(resolve=>release=resolve);await r.fulfill({response});finished=true;});}
 page.once('dialog',d=>d.accept());await button.click();
 if(mode==='race') {await expect.poll(()=>!!held).toBe(true);await page.evaluate(()=>dispatchEvent(new Event('applicant-interest-updated')));await expect(page.getByText('Submit Interest',{exact:true})).toBeVisible();release();await expect.poll(()=>finished).toBe(true);await expect(button).toBeEnabled();await expect(ribbon).toHaveCount(0);}
 else {await expect(ribbon).toBeVisible();if(mode==='manual'){await expect(ribbon).toContainText('Any interest slot charged');await expect(ribbon).not.toContainText('of 3');expect((await dashboard(f)).interestSubmissions).toHaveLength(2);}
 if(mode==='account'){const other=await seed('female');await context.addCookies([{name:'applicant_session',value:other.token,url:'http://127.0.0.1:3759'}]);await page.evaluate(()=>dispatchEvent(new Event('focus')));await expect(ribbon).toHaveCount(0);}
 if(mode==='event'){await c.mutation('gateFixture7579:change',{event:f.event,enabled:false});await page.evaluate(()=>dispatchEvent(new Event('focus')));await expect(ribbon).toHaveCount(0);}
 }
 console.log('Completed check');results.push({name:mode+' real backend scope/receipt check',state:await snap(f)});
 }
 await context.close();
 }
 fs.writeFileSync(out+'/live-results.json',JSON.stringify(results,null,2));console.log('Completed live product scenarios:',results.map(x=>x.name).join('\n'));
 }finally{await browser.close();}
})().catch(e=>{fs.writeFileSync(out+'/live-failure.txt',String(e.stack));console.error(e);process.exitCode=1;});
