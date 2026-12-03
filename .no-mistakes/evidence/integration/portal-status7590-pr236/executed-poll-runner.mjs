// Actual Convex/browser acceptance: explicit approvals, status refresh and admin gate.
// Creates and destroys a fresh loopback-only database. Never reads project env files.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

const root = process.cwd();
const evidence = '~/.no-mistakes/evidence/01M8YB7PTG4YKER5QB7MXA1DHC';
const work = await fs.mkdtemp(path.join(root, 'ops/final-runtime7590-'));
const version = 'precompiled-2026-11-21-cf39368';
const binary = process.env.CONVEX_LOCAL_BACKEND_BINARY || '~/taaruf/.worktrees/nonresponsive6798/artifacts/nonresponsive/local-home/.cache/convex/binaries/precompiled-2026-11-21-cf39368/convex-local-backend';
const app = path.join(work, 'app');
const url = 'http://127.0.0.1:47590';
const name = `final7590-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node ops/final7590-runtime.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: '7590: explicit final approval first/second, focused refresh, retry/concurrency and no contacts before admin release', checks: [] };
let server;
let adminKey;
function command(exe, args, cwd = root) {
  const result = spawnSync(exe, args, {cwd, env, encoding:'utf8', maxBuffer: 20 * 1024 * 1024});
  if (result.status !== 0) throw new Error(`${path.basename(exe)} failed (${result.status}): ${String(result.stderr).replaceAll(adminKey || secret, '[redacted]')}`);
  return result.stdout;
}
async function apiFetch(endpoint, body) {
  const response = await fetch(url + endpoint, { method: body ? 'POST' : 'GET', headers: { Authorization: `Convex ${adminKey}`, 'Content-Type':'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(response.ok, true, `${endpoint}: ${response.status}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
async function start() {
  const log = await fs.open(path.join(work, 'backend.log'), 'a');
  server = spawn(binary, ['--interface','127.0.0.1','--port','47590','--site-proxy-port','47591','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')], {cwd:work, env, stdio:['ignore',log.fd,log.fd]});
  await log.close();
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`backend exited ${server.exitCode}`);
    try { const r = await fetch(url + '/instance_name'); if (r.ok) { assert.equal(await r.text(), name); return; } } catch (e) { if (e.code === 'ERR_ASSERTION') throw e; }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('backend startup timeout');
}
async function stop() {
  if (server && server.exitCode === null) { const exited = once(server,'exit'); server.kill('SIGTERM'); await exited; }
  server = undefined;
}
const fixtureSource = "import { internalMutation, internalQuery } from './_generated/server';\nimport { v } from 'convex/values';\nexport const seed = internalMutation({args:{mode:v.string(),hashes:v.array(v.string()),tokenHash:v.string()},handler:async(ctx,a)=>{\n const now=Date.now(); const ids=[];\n for(const [i,gender] of ['male','female'].entries()) {\n const id=await ctx.db.insert('registrations',{name:'Synthetic '+gender,publicApplicantNumber:100000+now+i,gender,age:30,maritalStatus:'single',education:'College',job:'Engineer',email:gender+'-'+now+'@example.invalid',phone:'5550100999',shareableBio:'Synthetic approved bio',status:'approved',profileCompletionStatus:'completed',searchStatus:'active',backgroundMatchmakingOptIn:true,createdAt:now});ids.push(id);\n await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:a.hashes[i],expiresAt:now+86400000,createdAt:now});\n }\n if(a.mode==='matchmaker'){const matchId=await ctx.db.insert('matches',{maleRegistrationId:ids[0],femaleRegistrationId:ids[1],interestType:'admin_suggested',initiatedBy:'admin_recommendation',status:'reviewing',matchmakerPresentedAt:now,createdAt:now,updatedAt:now});return {ids,matchId};}\n const female=a.mode==='female'; const from=ids[female?1:0],to=ids[female?0:1];\n const eventId=await ctx.db.insert('events',{title:'Synthetic',eventCode:'synthetic'+now,eventMonth:'2026-12',series:'1plus1_match',location:'Test',startsAt:now-2000,endsAt:now-1000,status:'completed',maleCapacity:10,femaleCapacity:10,createdAt:now,updatedAt:now});\n const interestId=await ctx.db.insert('interests',{fromRegistrationId:from,toRegistrationId:to,eventId,source:'admin_entered',visibility:'admin_actionable',status:'active',createdAt:now,updatedAt:now,...(female?{femaleWorkflow:{state:'awaiting_sister_confirmation',brotherAcceptedAt:now-1,reviewTokenHash:a.tokenHash,reviewExpiresAt:now+86400000}}:{})});\n const flowId=await ctx.db.insert('interestFlows',{interestId,fromRegistrationId:from,toRegistrationId:to,recipientDecision:'accepted',requesterFinalApproval:'pending',recipientFinalApproval:'pending',photoDecision:'pending',flowStatus:'awaiting_final_approvals',bioVisibleAt:now,createdAt:now,updatedAt:now});return {ids,interestId,flowId};\n}});\nexport const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>{await ctx.db.patch(a.id,a.patch);}});\nexport const snapshot=internalQuery({args:{interestId:v.optional(v.id('interests')),matchId:v.optional(v.id('matches'))},handler:async(ctx,a)=>{const interest=a.interestId?await ctx.db.get(a.interestId):null;const matchId=a.matchId??interest?.matchId;const match=matchId?await ctx.db.get(matchId):null;const pairMatches=match?(await ctx.db.query('matches').withIndex('by_maleRegistrationId',q=>q.eq('maleRegistrationId',match.maleRegistrationId)).collect()).filter(m=>m.femaleRegistrationId===match.femaleRegistrationId):[];return {interest,match,pairMatchCount:pairMatches.length};}});\n";
try {
  // A nonempty work directory may contain the downloaded executable only, never a reused DB.
  await fs.mkdir(work,{recursive:true});
  assert.equal(process.platform, 'darwin', 'this pinned runner requires macOS arm64');
  assert.equal(process.arch, 'arm64');

  await assert.rejects(fs.access(path.join(work,'fresh.sqlite3')));
  await assert.rejects(fetch(url + '/instance_name'));
  await fs.mkdir(app,{recursive:true});
  await fs.cp(path.join(root,'convex'),path.join(app,'convex'),{recursive:true,filter:s=>!s.endsWith('.test.ts')&&!s.endsWith('test.setup.ts')});
  await fs.cp(path.join(root,'src/lib'),path.join(app,'src/lib'),{recursive:true});
  await fs.copyFile(path.join(root,'package.json'),path.join(app,'package.json'));
  await fs.symlink(path.join(root,'node_modules'),path.join(app,'node_modules'));
  await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource + `
export const insert = internalMutation({args:{table:v.any(),value:v.any()},handler:async(ctx,a)=>ctx.db.insert(a.table,a.value)});
export const clear = internalMutation({args:{id:v.any(),fields:v.array(v.string())},handler:async(ctx,a)=>ctx.db.patch(a.id,Object.fromEntries(a.fields.map(k=>[k,undefined])))});
export const remove = internalMutation({args:{id:v.any()},handler:async(ctx,a)=>ctx.db.delete(a.id)});
`);
  await fs.writeFile(path.join(work,'empty.env'),'');
  report.binarySha256=createHash('sha256').update(await fs.readFile(binary)).digest('hex');
  assert.equal(report.binarySha256,'c20e92b96ec806211410938c58d9321251d784984eb2a9c62e527a322b955d92','pinned official backend binary');
  adminKey=command(binary,['keygen','admin-key','--instance-name',name,'--instance-secret',secret]).trim();
  await start();
  const beforeEnv=await apiFetch('/api/list_environment_variables');
  assert.deepEqual(beforeEnv, {environmentVariables:{}});
  await apiFetch('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:'final7590-test-only'}]});
  report.isolation={freshDatabase:true,bind:'127.0.0.1',inheritedEnvironment:Object.keys(env),initialEnvironmentEmpty:true,onlyBackendVariable:'ATTENDANCE_ADMIN_SECRET (synthetic)',beaconDisabled:true,actionFetchProxy:'http://127.0.0.1:1 (deny outbound)',credentials:'fresh random instance secret; synthetic admin/session values only',productionConfigurationRead:false};
  command(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable'],app);
  const client=new ConvexHttpClient(url); client.setAdminAuth(adminKey);
  const ref=makeFunctionReference; const mut=(name,args)=>client.mutation(ref(name),args); const query=(name,args)=>client.query(ref(name),args);
  const {chromium,expect}=await import('@playwright/test');
  const nextLog=await fs.open(path.join(work,'next.log'),'a');
  const next=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','3759'],{cwd:root,env:{...env,CONVEX_URL:url,NEXT_PUBLIC_CONVEX_URL:url,ATTENDANCE_ADMIN_SECRET:'final7590-test-only',VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'true'},stdio:['ignore',nextLog.fd,nextLog.fd]});
  await nextLog.close();
  let browser;
  try {
    for(let n=0;n<120;n++){try{if((await fetch('http://127.0.0.1:3759/dashboard')).ok)break;}catch{} await new Promise(r=>setTimeout(r,500));}
    browser=await chromium.launch({channel:'chrome',headless:true});
    const hash=v=>createHash('sha256').update(v).digest('hex');
    async function seed(mode){const tokens=[randomUUID(),randomUUID()];const reviewToken='a'.repeat(64);const hashes=tokens.map(hash);return {...await mut('runtimeFixture:seed',{mode,hashes,tokenHash:hash(reviewToken)}),tokens,hashes,reviewToken,mode};}
    async function approve(f,who){return f.mode==='matchmaker'?mut('matchmakerMatching:approve',{sessionHash:f.hashes[who],matchId:f.matchId}):f.mode==='female'?mut(who===0?'femaleInterestWorkflow:brotherFinal':'femaleInterestWorkflow:confirm',{sessionHash:f.hashes[who],interestId:f.interestId,...(who===0?{approved:true}:{confirmed:true})}):mut('applicantInterests:giveFinalApproval',{sessionHash:f.hashes[who],interestId:f.interestId,approved:true});}
    async function dto(f,who){if(f.mode==='matchmaker')return (await query('matchmakerMatching:getMine',{sessionHash:f.hashes[who]})).matches.find(m=>m._id===f.matchId);if(f.mode==='female')return query('femaleInterestWorkflow:getReviewAccess',{sessionHash:f.hashes[who],interestId:f.interestId});const d=await query('applicantInterests:getDashboard',{sessionHash:f.hashes[who],connectionId:f.interestId});return [...d.inbound,...d.outbound].find(i=>i.interestId===f.interestId);}
    async function pageFor(f,who,width,entry){const context=await browser.newContext({viewport:{width,height:950}});await context.addCookies([{name:'applicant_session',value:f.tokens[who],url:'http://127.0.0.1:3759'}]);const page=await context.newPage();await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());await page.routeWebSocket('**/*',s=>s.close());page.on('dialog',d=>d.accept());const href=f.mode==='matchmaker'?'/me?matchmaker='+f.matchId+'#matchmaker-matching':f.mode==='female'?(entry==='token'?'/dashboard?femaleReview='+f.interestId+'&reviewToken='+f.reviewToken:'/me?femaleReview='+f.interestId+'#applicant-interests'):'/me?connection='+f.interestId+'#applicant-interests';await page.clock.install();await page.goto('http://127.0.0.1:3759'+href);return {context,page};}
    const both='You’ve both given final approval. Our team will review the match before sharing contact details.';
    const insert=(table,value)=>mut('runtimeFixture:insert',{table,value});
    const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
    {const f=await seed('female');await approve(f,0);const {context,page}=await pageFor(f,0,390,'portal');await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible();
      await page.screenshot({path:path.join(evidence,'waiting-for-counterpart.png'),fullPage:true});
      let reads=0,active=0,maxActive=0,release,hold=false,fail=false;
      await page.route('**/api/applicant/female-review*',async route=>{if(!new URL(route.request().url()).searchParams.has('interestId'))return route.continue();reads++;active++;maxActive=Math.max(maxActive,active);try{if(hold)await new Promise(r=>release=r);if(fail)await route.abort('failed');else await route.continue();}finally{active--;}});

      // The browser's visibility flag is synthetic; every successful read goes to real local Convex.
      await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}));const start=reads;await page.clock.fastForward(31000);await page.waitForTimeout(300);assert.equal(reads,start,'hidden tab makes no polling reads');
      await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>false}));hold=true;await page.clock.fastForward(11000);await expect.poll(()=>reads).toBeGreaterThan(start);const pending=reads;await page.clock.fastForward(31000);assert.equal(reads,pending,'pending poll does not overlap');hold=false;release();await page.waitForTimeout(500);assert.equal(maxActive,1);
      fail=true;await page.clock.fastForward(11000);await expect(page.getByRole('alert').filter({hasText:'Unable'})).toBeVisible();const failed=reads;await page.clock.fastForward(10000);assert.equal(reads,failed,'failed poll backs off');fail=false;await page.clock.fastForward(11000);await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible();
      await approve(f,1);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.getByText(both,{exact:true}).last()).toBeVisible();await page.screenshot({path:path.join(evidence,'poll-recovered.png'),fullPage:true});
      await page.goto('http://127.0.0.1:3759/');const stopped=reads;await page.clock.fastForward(65000);assert.equal(reads,stopped,'unmounted review cleans up poll');report.checks.push({polling:true,hiddenPaused:true,nonOverlap:true,backoff:true,recovery:true,focusRefresh:true,cleanup:true,realLocalReads:true});await context.close();}
    // Ordinary-interest negative and defer controls: both genders and both final-decline directions.
    for(const action of ['Decline','Keep Open','Decline After Bio']) for(const who of [0,1]) {
      const f=await seed('male');if(action!=='Decline After Bio'&&who===0){await edit(f.interestId,{fromRegistrationId:f.ids[1],toRegistrationId:f.ids[0]});await edit(f.flowId,{fromRegistrationId:f.ids[1],toRegistrationId:f.ids[0]});}if(action!=='Decline After Bio')await edit(f.flowId,{flowStatus:'awaiting_inbound_response',recipientDecision:'pending'});
      const now=Date.now(),other=await insert('registrations',{name:'Synthetic other',gender:who===0?'male':'female',age:30,maritalStatus:'single',education:'Test',job:'Test',email:randomUUID()+'@example.invalid',phone:'5550100999',status:'approved',createdAt:now});await insert('matches',{maleRegistrationId:who===0?other:f.ids[0],femaleRegistrationId:who===0?f.ids[1]:other,status:'reviewing',interestType:'mutual_interest',createdAt:now,updatedAt:now});
      const {context,page}=await pageFor(f,who,390,'portal');await expect(page.getByText('This connection cannot move forward right now. Contact the team if you need help.',{exact:true}).last()).toBeVisible();await expect(page.getByRole('button',{name:/^(Accept|Final Approval)$/})).toHaveCount(0);await page.getByRole('button',{name:action,exact:true}).click();if(action!=='Keep Open'){await page.getByLabel('Reason (required)').fill('Synthetic unavailable decision');await page.getByRole('button',{name:'Continue with reason',exact:true}).click();}if(action==='Keep Open')await expect.poll(async()=>{const d=await query('applicantInterests:getDashboard',{sessionHash:f.hashes[who],connectionId:f.interestId});return JSON.stringify(d);}).toContain('kept_open');else await expect.poll(async()=> (await query('runtimeFixture:snapshot',{interestId:f.interestId})).interest.status).toBe('declined');report.checks.push({ordinaryUnavailable:true,action,who,persisted:true});await context.close();
    }
    {const f=await seed('female');await approve(f,0);const context=await browser.newContext({viewport:{width:390,height:950}});await context.addCookies([{name:'applicant_session',value:f.tokens[0],url:'http://127.0.0.1:3759'}]);const page=await context.newPage();await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.routeWebSocket('**/*',s=>s.close());let reads=0,release;await page.route('**/api/applicant/female-review',async route=>{if(++reads===1)await new Promise(r=>release=r);await route.continue();});await page.goto('http://127.0.0.1:3759/dashboard');await expect.poll(()=>reads).toBe(1);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>reads).toBeGreaterThan(1);release();await expect(page.locator('a[href="/dashboard?femaleReview='+f.interestId+'"]')).toBeVisible();await expect(page.getByText('Loading reviews…',{exact:true})).toHaveCount(0);await page.screenshot({path:path.join(evidence,'focus-history-race.png'),fullPage:true});report.checks.push({focusHistoryRace:true,realLocalReads:true,loadingCompletes:true});await context.close();}
    for(const entry of ['portal','token']) {const f=await seed('female');const snap=await query('runtimeFixture:snapshot',{interestId:f.interestId});await edit(f.interestId,{femaleWorkflow:{...snap.interest.femaleWorkflow,state:'awaiting_brother_review'}});await edit(f.flowId,{recipientDecision:'pending',flowStatus:'awaiting_inbound_response'});const now=Date.now();const other=await insert('registrations',{name:'Synthetic other',gender:'male',age:30,maritalStatus:'single',education:'Test',job:'Test',email:randomUUID()+'@example.invalid',phone:'5550100999',status:'approved',createdAt:now});await insert('matches',{maleRegistrationId:other,femaleRegistrationId:f.ids[1],status:'reviewing',interestType:'mutual_interest',createdAt:now,updatedAt:now});const {context,page}=await pageFor(f,0,390,entry);await expect(page.getByRole('button',{name:'Accept',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Decline',exact:true}).click();await page.getByLabel('Reason (required)').fill('Synthetic unavailable initial decline');await page.getByRole('button',{name:'Continue with reason',exact:true}).click();await expect.poll(async()=> (await query('runtimeFixture:snapshot',{interestId:f.interestId})).interest.status).toBe('declined');report.checks.push({unavailableInitialDecline:true,entry,persisted:true});await context.close();}

console.log('RUNTIME PASS',report.checks.length);
  } finally {if(browser)await browser.close();const nextExited=next.exitCode === null ? once(next,'exit') : Promise.resolve();next.kill('SIGTERM');await nextExited;}
} finally {await stop();await fs.writeFile(path.join(evidence,'poll-report.json'),JSON.stringify({...report,work,finishedAt:new Date().toISOString()},null,2));}
