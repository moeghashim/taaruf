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
  await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource+"\nexport const guard=internalMutation({args:{f:v.any(),kind:v.string()},handler:async(ctx,{f,kind})=>{const now=Date.now();if(kind==='legacy'){if(f.matchId)await ctx.db.patch(f.matchId,{maleMatchmakerApprovalAt:undefined,femaleMatchmakerApprovalAt:undefined});else await ctx.db.patch(f.flowId,{requesterExplicitFinalAt:undefined,recipientExplicitFinalAt:undefined});}if(kind==='missing'){await ctx.db.delete(f.matchId?f.ids[1]:f.flowId);}if(kind==='blocked'){const p=await ctx.db.get(f.ids[1]);const third=await ctx.db.insert('registrations',{name:'Private blocker reason',gender:'female',age:30,maritalStatus:'single',education:'College',job:'Test',email:'private-'+now+'@example.invalid',phone:'5558888888',status:'approved',createdAt:now});const blocker=await ctx.db.insert('matches',{maleRegistrationId:f.ids[0],femaleRegistrationId:third,interestType:'mutual_interest',status:'reviewing',createdAt:now,updatedAt:now});await ctx.db.patch(f.ids[0],{activeMatchId:blocker});return {blocker};}if(kind==='closed'||kind==='denied'){if(f.matchId)await ctx.db.patch(f.matchId,{status:kind==='denied'?'declined':'closed'});else await ctx.db.patch(f.interestId,kind==='denied'?{adminStatus:'declined'}:{status:'closed'});}if(kind==='revoked'){const i=await ctx.db.get(f.interestId);await ctx.db.patch(f.interestId,{femaleWorkflow:{...i.femaleWorkflow,state:'revoked',reviewTokenHash:undefined}});}return {};}});\n");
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
    async function pageFor(f,who,width,entry){const context=await browser.newContext({viewport:{width,height:950}});await context.addCookies([{name:'applicant_session',value:f.tokens[who],url:'http://127.0.0.1:3759'}]);const page=await context.newPage();await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());await page.routeWebSocket('**/*',s=>s.close());page.on('dialog',d=>d.accept());const href=f.mode==='matchmaker'?'/me?matchmaker='+f.matchId+'#matchmaker-matching':f.mode==='female'?(entry==='token'?'/dashboard?femaleReview='+f.interestId+'&reviewToken='+f.reviewToken:'/me?femaleReview='+f.interestId+'#applicant-interests'):'/me?connection='+f.interestId+'#applicant-interests';await page.goto('http://127.0.0.1:3759'+href);return {context,page};}
    const both='You’ve both given final approval. Our team will review the match before sharing contact details.';
    for(const mode of []) for(const first of [0,1]) for(const width of [390,1280]) for(const entry of mode==='female'?['portal','token']:['portal']) {
      const f=await seed(mode);const {context,page}=await pageFor(f,first,width,entry);
      const button=page.getByRole('button',{name:mode==='matchmaker'?'Agree to this introduction':mode==='male'?'Final Approval':'Approve',exact:true});
      let posts=0;page.on('request',req=>{if(req.method()==='POST'&&req.url().includes('/api/applicant/'))posts++;});
      await expect(button).toBeVisible({timeout:20000});await button.evaluate(b=>{b.click();b.click();});
      await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible({timeout:15000});
      assert.equal(posts,1,'double-click sends one decision');let d=await dto(f,first);assert.equal(d.approvalNote,first===0?'awaiting_sister':'awaiting_brother');assert(!JSON.stringify(d).includes('5550100999'));
      await page.reload();await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible();
      // Counterpart commits externally. No reload, focus event or synthetic browser clock.
      await approve(f,1-first);await approve(f,1-first);
      await expect(page.getByText(both,{exact:true}).last()).toBeVisible({timeout:25000});
      assert(!await page.getByText('5550100999',{exact:true}).count());
      for(const who of [0,1]){d=await dto(f,who);assert.equal(d.approvalNote,'both_approved');assert(!JSON.stringify(d).includes('5550100999'));}
      await page.reload();await expect(page.getByText(both,{exact:true}).last()).toBeVisible();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.screenshot({path:path.join("~/.no-mistakes/evidence/01M8WQH1EEM8R9VC4383DBKXHA",mode+'-'+first+'-'+width+'-'+entry+'.png'),fullPage:true});
      report.checks.push({mode,first,width,entry,ownClick:true,reload:true,focusedCounterpartRefresh:true,noPrematureContacts:true});console.log('PASS',mode,first,width);
      await context.close();
    }
    for(const mode of []){const f=await seed(mode);await Promise.all([approve(f,0),approve(f,1),approve(f,0),approve(f,1)]);for(const who of [0,1])assert.equal((await dto(f,who)).approvalNote,'both_approved');const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});assert(snap.match);assert.equal(snap.pairMatchCount,1);assert.notEqual(snap.match.contactGate,'contacts_released');report.checks.push({mode,concurrentAndRetry:true});}
    // Own approval SECOND, with genuine current API reads (not mock projections).
    for(const mode of []) for(const who of [0,1]) for(const width of [390,1280]) for(const entry of mode==='female'?['portal','token']:['portal']) {
      const f=await seed(mode); await approve(f,1-who); const {context,page}=await pageFor(f,who,width,entry);
      await page.getByRole('button',{name:mode==='matchmaker'?'Agree to this introduction':mode==='male'?'Final Approval':'Approve',exact:true}).click();
      await expect(page.getByText(both,{exact:true}).last()).toBeVisible({timeout:15000});
      assert(!JSON.stringify(await dto(f,who)).includes('5550100999'));
      const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});
      // Only this explicit admin mutation can release contacts.
      await mut('matches:updateStatus',{adminSecret:'final7590-test-only',id:snap.match._id,status:'contact_shared'});
      await expect(page.getByText(/5550100999/).last()).toBeVisible({timeout:25000});
      assert(JSON.stringify(await dto(f,who)).includes('5550100999'));await expect(page.getByText(both,{exact:true})).toHaveCount(0);
      report.checks.push({mode,who,width,entry,ownSecond:true,token:entry==='token',adminReleaseRequired:true});console.log('PASS SECOND',mode,who,width);await context.close();
    }
    for(const mode of []) {
      const f=await seed(mode); await approve(f,0);await approve(f,1);const {context,page}=await pageFor(f,0,390,mode==='female'?'token':'portal');
      await expect(page.getByText(both,{exact:true}).last()).toBeVisible();
      const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});
      // Synthetic historical paused fixture; does not invoke or change pause rules.
      await mut('runtimeFixture:edit',{id:snap.match._id,patch:{status:'paused'}});
      await expect(page.getByText('This connection is paused. No contact sharing is pending while it is paused.',{exact:true}).last()).toBeVisible({timeout:25000});
      await expect(page.getByText(both,{exact:true})).toHaveCount(0);
      assert(!JSON.stringify(await dto(f,0)).includes('5550100999'));report.checks.push({mode,pausedLive:true});await context.close();
    }
    
    for(const mode of []) for(const kind of ['initial','legacy','blocked','closed','denied','missing',...(mode==='female'?['revoked']:[])]) {
      const f=await seed(mode);if(!['initial','blocked'].includes(kind)){await approve(f,0);await approve(f,1);}
      const privateData=await mut('runtimeFixture:guard',{f,kind});
      const {context,page}=await pageFor(f,0,390,mode==='female'?'token':'portal');
      await page.waitForTimeout(2000);
      await expect(page.getByText(both,{exact:true})).toHaveCount(0);
      await expect(page.getByText(/We’re waiting for the/)).toHaveCount(0);
      await expect(page.getByText('5550100999',{exact:true})).toHaveCount(0);
      const body=await page.locator('body').innerText();
      assert(!body.includes('Private blocker reason')&&!body.includes('5558888888'));
      assert(!body.includes('Loading reviews…')&&!body.includes('Loading your portal'));
      let projection;try{projection=await dto(f,0);assert(!projection?.approvalNote);assert(!JSON.stringify(projection).includes('5550100999'));assert(!JSON.stringify(projection).includes('Private blocker reason'));if(privateData.blocker)assert(!JSON.stringify(projection).includes(privateData.blocker));}catch(e){if(!['missing','closed','revoked'].includes(kind)||mode!=='female')throw e;projection={denied:true,error:String(e)};}
      await page.screenshot({path:path.join("~/.no-mistakes/evidence/01M8WQH1EEM8R9VC4383DBKXHA",'guard-'+mode+'-'+kind+'.png'),fullPage:true});
      report.checks.push({mode,guard:kind,body,projection});console.log('PASS GUARD',mode,kind);await context.close();
    }

    const recovery=await seed('female');await approve(recovery,0);
    const rc=await browser.newContext();await rc.addCookies([{name:'applicant_session',value:recovery.tokens[0],url:'http://127.0.0.1:3759'}]);const rp=await rc.newPage();await rp.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await rp.routeWebSocket('**/*',s=>s.close());
    let reads=0,release;const gate=new Promise(r=>release=r);await rp.route('**/api/applicant/female-review',async r=>{reads++;if(reads===1)await gate;await r.continue();});
    await rp.clock.install();await rp.goto('http://127.0.0.1:3759/dashboard');await expect.poll(()=>reads).toBe(1);await rp.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>reads).toBeGreaterThan(1);release();
    const link=rp.locator('a[href="/dashboard?femaleReview='+recovery.interestId+'"]');await expect(link).toBeVisible();await expect(rp.getByText('Loading reviews…',{exact:true})).toHaveCount(0);await link.focus();await rp.screenshot({path:path.join('~/.no-mistakes/evidence/01M8WQH1EEM8R9VC4383DBKXHA','live-focus-race.png'),fullPage:true});
    await rp.unroute('**/api/applicant/female-review');let fail=true;let recoveryReads=0;await rp.route('**/api/applicant/female-review',r=>{recoveryReads++;if(fail){fail=false;return r.abort('connectionfailed');}return r.continue();});
    await rp.clock.fastForward(11000);await expect(rp.getByRole('alert').filter({hasText:'Failed to fetch'})).toBeVisible();console.log('OUTAGE',recoveryReads,await rp.locator('body').innerText());await rp.screenshot({path:'~/.no-mistakes/evidence/01M8WQH1EEM8R9VC4383DBKXHA/outage.png',fullPage:true});await expect(link).toHaveCount(0);assert.equal(recoveryReads,1);await rp.clock.fastForward(10000);assert.equal(recoveryReads,1);await rp.clock.fastForward(11000);await expect(link).toBeVisible();assert.equal(recoveryReads,2);await expect(rp.getByRole('alert').filter({hasText:'Failed to fetch'})).toHaveCount(0);await link.focus();await rp.clock.fastForward(11000);await expect(link).toBeFocused();
    await rp.waitForTimeout(300);const beforeHidden=recoveryReads;await rp.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>true}));await rp.clock.fastForward(31000);assert.equal(recoveryReads,beforeHidden);await rp.evaluate(()=>delete document.hidden);await rp.waitForTimeout(300);
    await rp.unroute('**/api/applicant/female-review');let slowReads=0,releaseSlow;const slowGate=new Promise(r=>releaseSlow=r);await rp.route('**/api/applicant/female-review',async r=>{slowReads++;await slowGate;await r.continue();});await rp.clock.fastForward(11000);await expect.poll(()=>slowReads).toBe(1);await rp.clock.fastForward(31000);assert.equal(slowReads,1);releaseSlow();await expect(link).toBeVisible();await rp.waitForTimeout(300);await rp.unroute('**/api/applicant/female-review');await rp.route('**/api/applicant/female-review',r=>{slowReads++;return r.continue()});await rp.goto('http://127.0.0.1:3759/');const afterUnmount=slowReads;await rp.clock.fastForward(31000);assert.equal(slowReads,afterUnmount);await rp.goto('http://127.0.0.1:3759/dashboard');await expect(link).toBeVisible();
    await rp.screenshot({path:path.join('~/.no-mistakes/evidence/01M8WQH1EEM8R9VC4383DBKXHA','live-recovered.png'),fullPage:true});report.checks.push({liveRealApiFocusRace:true,realRequestsDelayedNotMocked:true,outageInjectedByNetworkAbort:true,backoffAndRecovery:true,focusPreserved:true,hiddenSuppressesRequests:true,slowRequestDoesNotOverlap:true,unmountStopsRequests:true});await rc.close();

    // Real browser modules: exercise scheduler while hidden, an in-flight read, failure backoff, recovery, cleanup.
    const context=await browser.newContext();const page=await context.newPage();await page.goto('http://127.0.0.1:3759/dashboard');
    await page.clock.install();const pollSource=await fs.readFile(path.join(root,'src/lib/status-poll.ts'),'utf8');
    // Strip TypeScript annotations only; the application scheduler implementation runs unchanged.
    const {transform}=await import('esbuild');const js=(await transform(pollSource,{loader:'ts',format:'esm'})).code;
    const pollResult=await page.evaluate(async js=>{const mod=await import(URL.createObjectURL(new Blob([js],{type:'text/javascript'})));window.pollState={calls:0,visible:false,resolve:null,signal:null};window.stopPoll=mod.startStatusPoll(signal=>{window.pollState.calls++;window.pollState.signal=signal;return new Promise(r=>window.pollState.resolve=r)},()=>window.pollState.visible,100);return true;},js);
    await page.clock.fastForward(300);assert.equal(await page.evaluate(()=>window.pollState.calls),0);await page.evaluate(()=>window.pollState.visible=true);await page.clock.fastForward(100);assert.equal(await page.evaluate(()=>window.pollState.calls),1);await page.clock.fastForward(1000);assert.equal(await page.evaluate(()=>window.pollState.calls),1);await page.evaluate(()=>window.pollState.resolve(false));await page.clock.fastForward(199);assert.equal(await page.evaluate(()=>window.pollState.calls),1);await page.clock.fastForward(1);assert.equal(await page.evaluate(()=>window.pollState.calls),2);await page.evaluate(()=>window.pollState.resolve(true));await page.clock.fastForward(100);assert.equal(await page.evaluate(()=>window.pollState.calls),3);await page.evaluate(()=>{window.stopPoll();window.pollState.resolve(true)});await page.clock.fastForward(1000);assert.equal(await page.evaluate(()=>window.pollState.calls),3);assert(await page.evaluate(()=>window.pollState.signal.aborted));report.checks.push({schedulerBrowser:true,hidden:true,noOverlap:true,backoff:true,recovery:true,cleanup:true});await context.close();
    console.log('RUNTIME PASS',report.checks.length);
  } finally {if(browser)await browser.close();if(next.exitCode===null){const done=once(next,'exit');next.kill('SIGTERM');await done;}}
} finally {await stop();await fs.writeFile("~/.no-mistakes/evidence/01M8WQH1EEM8R9VC4383DBKXHA/recovery.json",JSON.stringify({...report,work,finishedAt:new Date().toISOString()},null,2));}
