const {chromium,expect}=require('@playwright/test');
const fs=require('node:fs');
const http=require('node:http');
const {spawn}=require('node:child_process');
const evidence='~/.no-mistakes/evidence/01M93CNFXJQ3AY6TZHVG7SV5RW';
const origin='http://127.0.0.1:38258';
const results=[],backendCalls=[];
const expected=fs.readFileSync('src/app/privacy/__fixtures__/approved-policy.md','utf8').replace(/\[\*\*(.*?)\*\*\]\(mailto:[^)]+\)/g,'$1').replace(/^#{1,2} /gm,'').replace(/^- /gm,'').replace(/\*\*/g,'').replace(/\s+/g,' ').trim();
const server=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw||'{}');backendCalls.push({url:req.url,body});let value=null;
if(body.path==='events:getPublicActive')value=[];
else if(body.path==='events:getPublicByCodeFresh')value={_id:'synthetic-event',eventCode:'synthetic-privacy',title:'Synthetic Privacy Event',location:'Local Test Venue',startsAt:2000000000000,endsAt:2000003600000,visibility:'public'};
res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({status:'success',value}));});
let browser,child;let log='';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await new Promise(r=>server.listen(38259,'127.0.0.1',r));
child=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','38258'],{env:{...process.env,CONVEX_URL:'http://127.0.0.1:38259',NEXT_PUBLIC_CONVEX_URL:'http://127.0.0.1:38259',VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'false'},stdio:['ignore','pipe','pipe']});
child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);
for(let i=0;i<120;i++){try{if((await fetch(origin+'/privacy')).ok)break;}catch{}if(i===119)throw Error('App never ready');await pause(500);}
browser=await chromium.launch({headless:true,channel:'chrome'});
async function context(width){const c=await browser.newContext({viewport:{width,height:1000}});await c.routeWebSocket('**/*',s=>s.close());await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());return c;}
async function policy(page){await expect(page.locator('article')).toBeVisible();expect((await page.locator('article').innerText()).replace(/\s+/g,' ').trim()).toBe(expected);expect(await page.locator('article a').evaluateAll(as=>as.map(a=>a.getAttribute('href')))).toEqual(['mailto:1plus1@plus1htx.org','mailto:1plus1@plus1htx.org']);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(page.getByRole('heading',{level:1})).toHaveText('1 Plus 1 Privacy Policy');}
for(const width of [1440,390]){const c=await context(width),p=await c.newPage();expect((await p.goto(origin+'/privacy')).status()).toBe(200);await policy(p);await p.screenshot({path:`${evidence}/privacy-${width}.png`,fullPage:true});fs.writeFileSync(`${evidence}/rendered-policy-${width}.txt`,await p.locator('article').innerText());results.push({scenario:`Unauthenticated ${width}px policy: complete approved text, mail links, no horizontal overflow`,result:'pass'});await c.close();}
{
const c=await context(1440),p=await c.newPage();await p.goto(origin);const link=p.locator('footer').getByRole('link',{name:'Privacy Policy',exact:true});await link.scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/homepage-footer.png`});await link.focus();await p.keyboard.press('Enter');await expect(p).toHaveURL(origin+'/privacy');await policy(p);await p.getByRole('link',{name:'Back to home'}).click();await expect(p).toHaveURL(origin+'/');results.push({scenario:'Homepage footer opens public policy via keyboard and Back to home returns',result:'pass'});await c.close();}
for(const [path,width] of [['/register',1440],['/register/synthetic-privacy',390]]){
 const c=await context(width),p=await c.newPage(),writes=[];
 await c.route(origin+'/api/photos/upload',r=>r.fulfill({json:{storageId:'synthetic-photo'}}));
 await c.route(origin+'/api/create-checkout-session',r=>{writes.push(r.request().postDataJSON());return r.fulfill({status:500,json:{error:'Synthetic checkout boundary; no payment or registration created'}})});
 await p.goto(origin+path);await expect(p.locator('#name')).toBeVisible();await expect(p.locator('input[type=checkbox]')).toHaveCount(2);
 const bg=p.locator('#backgroundCheckConsent'),optional=p.locator('#backgroundMatchmakingOptIn');await expect(bg).not.toBeChecked();await expect(optional).not.toBeChecked();
 for(const [id,value] of Object.entries({name:'Synthetic Privacy Applicant',dateOfBirth:'1995-01-01',job:'Synthetic engineer',ethnicity:'Synthetic ethnicity',email:'synthetic@example.invalid',phone:'5550108258',spouseRequirement1:'Kindness',spouseRequirement2:'Faith',spouseRequirement3:'Respect',basicBio:'Synthetic applicant for isolated browser testing.'}))await p.locator('#'+id).fill(value);
 for(const [id,value] of Object.entries({gender:'male',maritalStatus:'single',prayerCommitment:'always_five',photoSharingPermission:'no'}))await p.locator('#'+id).selectOption(value);
 await p.locator('#education').selectOption({index:1});await p.locator('#hijabResponse').selectOption({index:1});
 await p.locator('#photos').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ioAAAAASUVORK5CYII=','base64')});await expect(p.getByText('1 / 3 uploaded')).toBeVisible();
 const submit=p.getByRole('button',{name:'Proceed to payment ($10)',exact:true});await submit.click();await expect(p.getByText('You must consent to a background check to register',{exact:true})).toBeVisible();expect(writes).toHaveLength(0);
 const link=p.getByRole('link',{name:'Privacy Policy (opens in a new tab)',exact:true});await expect(link).toHaveAttribute('rel','noopener noreferrer');const popupPromise=p.waitForEvent('popup');await link.focus();await p.keyboard.press('Enter');const popup=await popupPromise;await popup.waitForLoadState();await policy(popup);await popup.close();await expect(p.locator('#name')).toHaveValue('Synthetic Privacy Applicant');await expect(bg).not.toBeChecked();await expect(optional).not.toBeChecked();
 await bg.check();await submit.click();await expect(p.getByText('Failed to proceed to payment. Please try again.',{exact:true})).toBeVisible();expect(writes).toHaveLength(1);expect(writes[0].backgroundMatchmakingOptIn).toBe(false);expect(writes[0].eventCode).toBe(path==='/register'?undefined:'synthetic-privacy');
 await optional.check();await submit.click();await expect.poll(()=>writes.length).toBe(2);expect(writes[1].backgroundMatchmakingOptIn).toBe(true);await expect(submit).toBeEnabled();
 await bg.uncheck();await submit.click();await expect(p.getByText('You must consent to a background check to register',{exact:true})).toBeVisible();expect(writes).toHaveLength(2);
 await link.scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/${width===1440?'normal':'event'}-signup-consent.png`});
 fs.writeFileSync(`${evidence}/${width===1440?'normal':'event'}-checkout-payloads.json`,JSON.stringify(writes,null,2));results.push({scenario:`Local ${path} at ${width}px: new-tab policy preserves form; unchecked background check blocks; optional matching false/true reaches intercepted checkout; no added checkbox`,result:'pass'});await c.close();
}
})().catch(e=>{results.push({result:'fail',error:e.stack});process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(child){child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));}await new Promise(r=>server.close(r));fs.writeFileSync(evidence+'/browser-results.json',JSON.stringify({results,backendCalls},null,2));fs.writeFileSync(evidence+'/local-server.log',log);console.log(JSON.stringify(results,null,2));});
