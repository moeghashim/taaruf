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
const fixtureSource = "import { internalMutation, internalQuery } from './_generated/server';\nimport { v } from 'convex/values';\nexport const seed = internalMutation({args:{mode:v.string(),hashes:v.array(v.string()),tokenHash:v.string()},handler:async(ctx,a)=>{\n const now=Date.now(); const ids=[];\n for(const [i,gender] of ['male','female'].entries()) {\n const id=await ctx.db.insert('registrations',{name:'Synthetic '+gender,publicApplicantNumber:100000+now+i,gender,age:30,maritalStatus:'single',education:'College',job:'Engineer',email:gender+'-'+now+'@example.invalid',phone:'5550100999',shareableBio:'Synthetic approved bio',status:'approved',profileCompletionStatus:'completed',searchStatus:'active',backgroundMatchmakingOptIn:true,createdAt:now});ids.push(id);\n await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:a.hashes[i],expiresAt:now+86400000,createdAt:now});\n }\n if(a.mode==='matchmaker'){const matchId=await ctx.db.insert('matches',{maleRegistrationId:ids[0],femaleRegistrationId:ids[1],interestType:'admin_suggested',initiatedBy:'admin_recommendation',status:'reviewing',matchmakerPresentedAt:now,createdAt:now,updatedAt:now});return {ids,matchId};}\n const female=a.mode==='female'; const from=ids[female?1:0],to=ids[female?0:1];\n const eventId=await ctx.db.insert('events',{title:'Synthetic',eventCode:'synthetic'+now,eventMonth:'2026-12',series:'1plus1_match',location:'Test',startsAt:now-2000,endsAt:now-1000,status:'completed',maleCapacity:10,femaleCapacity:10,createdAt:now,updatedAt:now});\n const interestId=await ctx.db.insert('interests',{fromRegistrationId:from,toRegistrationId:to,eventId,source:'admin_entered',visibility:'admin_actionable',status:'active',createdAt:now,updatedAt:now,...(female?{femaleWorkflow:{state:'awaiting_sister_confirmation',brotherAcceptedAt:now-1,reviewTokenHash:a.tokenHash,reviewExpiresAt:now+86400000}}:{})});\n const flowId=await ctx.db.insert('interestFlows',{interestId,fromRegistrationId:from,toRegistrationId:to,recipientDecision:'accepted',requesterFinalApproval:'pending',recipientFinalApproval:'pending',photoDecision:'pending',flowStatus:'awaiting_final_approvals',bioVisibleAt:now,createdAt:now,updatedAt:now});return {ids,interestId,flowId};\n}});\nexport const clear=internalMutation({args:{id:v.string(),keys:v.array(v.string())},handler:async(ctx,a)=>{await ctx.db.patch(a.id,Object.fromEntries(a.keys.map(k=>[k,undefined])));}});\nexport const remove=internalMutation({args:{id:v.string()},handler:async(ctx,a)=>{await ctx.db.delete(a.id);}});\nexport const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>{await ctx.db.patch(a.id,a.patch);}});\nexport const snapshot=internalQuery({args:{interestId:v.optional(v.id('interests')),matchId:v.optional(v.id('matches'))},handler:async(ctx,a)=>{const interest=a.interestId?await ctx.db.get(a.interestId):null;const matchId=a.matchId??interest?.matchId;const match=matchId?await ctx.db.get(matchId):null;const pairMatches=match?(await ctx.db.query('matches').withIndex('by_maleRegistrationId',q=>q.eq('maleRegistrationId',match.maleRegistrationId)).collect()).filter(m=>m.femaleRegistrationId===match.femaleRegistrationId):[];return {interest,match,pairMatchCount:pairMatches.length};}});\n";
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
  await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource);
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
    for(const mode of ['male','female','matchmaker']) for(const first of [0,1]) for(const width of [390,1280]) for(const entry of mode==='female'?['portal','token']:['portal']) {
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
      await page.screenshot({path:path.join(work,mode+'-'+first+'-'+width+'-'+entry+'.png'),fullPage:true});
      report.checks.push({mode,first,width,entry,ownClick:true,reload:true,focusedCounterpartRefresh:true,noPrematureContacts:true});console.log('PASS',mode,first,width);
      await context.close();
    }
    for(const mode of ['male','female','matchmaker']){const f=await seed(mode);await Promise.all([approve(f,0),approve(f,1),approve(f,0),approve(f,1)]);for(const who of [0,1])assert.equal((await dto(f,who)).approvalNote,'both_approved');const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});assert(snap.match);assert.equal(snap.pairMatchCount,1);assert.notEqual(snap.match.contactGate,'contacts_released');report.checks.push({mode,concurrentAndRetry:true});}
    // Own approval SECOND, with genuine current API reads (not mock projections).
    for(const mode of ['male','female','matchmaker']) for(const who of [0,1]) for(const width of [390,1280]) for(const entry of mode==='female'?['portal','token']:['portal']) {
      const f=await seed(mode); await approve(f,1-who); const {context,page}=await pageFor(f,who,width,entry);
      await page.getByRole('button',{name:mode==='matchmaker'?'Agree to this introduction':mode==='male'?'Final Approval':'Approve',exact:true}).click();
      await expect(page.getByText(both,{exact:true}).last()).toBeVisible({timeout:15000});
      assert(!JSON.stringify(await dto(f,who)).includes('5550100999'));
      const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});
      // Only this explicit admin mutation can release contacts.
      await mut('matches:updateStatus',{adminSecret:'final7590-test-only',id:snap.match._id,status:'contact_shared'});
      await expect(page.getByText(/5550100999/).last()).toBeVisible({timeout:25000});
      assert(JSON.stringify(await dto(f,who)).includes('5550100999'));
      report.checks.push({mode,who,width,entry,ownSecond:true,token:entry==='token',adminReleaseRequired:true});console.log('PASS SECOND',mode,who,width);await context.close();
    }
    for(const mode of ['male','female','matchmaker']) {
      const f=await seed(mode); await approve(f,0);await approve(f,1);const {context,page}=await pageFor(f,0,390,mode==='female'?'token':'portal');
      await expect(page.getByText(both,{exact:true}).last()).toBeVisible();
      const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});
      // Synthetic historical paused fixture; does not invoke or change pause rules.
      await mut('runtimeFixture:edit',{id:snap.match._id,patch:{status:'paused'}});
      await expect(page.getByText('This connection is paused. No contact sharing is pending while it is paused.',{exact:true}).last()).toBeVisible({timeout:25000});
      await expect(page.getByText(both,{exact:true})).toHaveCount(0);
      assert(!JSON.stringify(await dto(f,0)).includes('5550100999'));report.checks.push({mode,pausedLive:true});await context.close();
    }

    // Independent negative oracle: none of these synthetic invalidations may promise review or disclose contacts/private reasons.
    for (const mode of ['male','female','matchmaker']) for(const guard of ['closed','declined','blocked','missing','legacy',...(mode==='matchmaker'?['withdrawn']:['denied',...(mode==='female'?['revoked']:[])])]) {
      const f=await seed(mode);await approve(f,0);await approve(f,1);
      const snap=await query('runtimeFixture:snapshot',{...(f.interestId?{interestId:f.interestId}:{matchId:f.matchId})});
      if(['closed','declined'].includes(guard))await mut('runtimeFixture:edit',{id:snap.match._id,patch:{status:guard}});
      if(guard==='blocked'){const other=await seed('matchmaker');await mut('runtimeFixture:edit',{id:f.ids[1],patch:{activeMatchId:other.matchId,searchStatus:'paused'}});}
      if(guard==='missing')await mut('runtimeFixture:remove',{id:mode==='matchmaker'?f.ids[1]:f.flowId});
      if(guard==='legacy'){
        await mut('runtimeFixture:clear',{id:mode==='matchmaker'?f.matchId:f.flowId,keys:mode==='matchmaker'?['maleMatchmakerApprovalAt','femaleMatchmakerApprovalAt']:['requesterExplicitFinalAt','recipientExplicitFinalAt']});
      }
      if(guard==='denied')await mut('runtimeFixture:edit',{id:f.interestId,patch:{adminStatus:'declined'}});
      if(guard==='revoked')await mut('runtimeFixture:edit',{id:f.interestId,patch:{femaleWorkflow:{...snap.interest.femaleWorkflow,state:'revoked'}}});
      if(guard==='withdrawn')await mut('runtimeFixture:edit',{id:f.matchId,patch:{matchmakerWithdrawnAt:Date.now()}});
      for(const who of [0,1]){
        let d;try{d=await dto(f,who);}catch(e){d={accessDenied:true};}
        assert(!d?.approvalNote,'invalid state cannot promise review');assert(!JSON.stringify(d).includes('5550100999'));assert(!JSON.stringify(d).includes('activeMatchId'));
        const {context,page}=await pageFor(f,who,390,mode==='female'?'token':'portal');
        await page.waitForLoadState('networkidle');await page.waitForTimeout(500);
        assert.equal(await page.getByText(both,{exact:true}).count(),0);
        assert.equal(await page.getByText(/We’re waiting for the/).count(),0);
        assert.equal(await page.getByText(/5550100999/).count(),0);
        if(who===0)await page.screenshot({path:path.join(work,`guard-${mode}-${guard}.png`),fullPage:true});
        report.checks.push({mode,guard,who,noFalseReviewPromise:true,noContactLeak:true,projection:d});await context.close();
      }
      console.log('PASS GUARD',mode,guard);
    }
    // Real local API outage and recovery: network is disabled at the browser, no fabricated payloads.
    {const f=await seed('female');await approve(f,0);const {context,page}=await pageFor(f,0,390,'token');
      await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible();
      await context.setOffline(true);await page.waitForTimeout(11500);
      await expect(page.getByText(/We’re waiting for the/)).toHaveCount(0);
      await context.setOffline(false);await approve(f,1);
      await expect(page.getByText(both,{exact:true}).last()).toBeVisible({timeout:45000});
      await page.screenshot({path:path.join(work,'real-outage-recovery.png'),fullPage:true});
      report.checks.push({realApiOutageRecovery:true});await context.close();}

    console.log('RUNTIME PASS',report.checks.length);
  } finally {if(browser)await browser.close();const nextExit=once(next,'exit');next.kill('SIGTERM');await nextExit;}
} finally {await stop();await fs.writeFile(path.join(root,'audit-runtime7590.json'),JSON.stringify({...report,work,finishedAt:new Date().toISOString()},null,2));}
