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
      await page.screenshot({path:path.join(evidence,mode+'-'+first+'-'+width+'-'+entry+'.png'),fullPage:true});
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
        // Independent adversarial oracle: no positive review promise without both current explicit consents.
    const insert=(table,value)=>mut('runtimeFixture:insert',{table,value});
    const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
    for(const mode of ['male','female','matchmaker']) for(const state of ['closed','unavailable','missing','legacy',...(mode==='matchmaker'?['revoked']:['denied','revoked','declined'])]) {
      const f=await seed(mode);await approve(f,0);await approve(f,1);
      const snap=await query('runtimeFixture:snapshot',f.interestId?{interestId:f.interestId}:{matchId:f.matchId});
      if(state==='closed')await edit(snap.match._id,{status:'closed'});
      if(state==='unavailable') {const now=Date.now();const other=await insert('registrations',{name:'Synthetic Other',gender:'male',age:33,maritalStatus:'single',education:'Test',job:'Test',email:randomUUID()+'@example.invalid',phone:'5550100999',status:'approved',createdAt:now});await insert('matches',{maleRegistrationId:other,femaleRegistrationId:f.ids[1],status:'reviewing',interestType:'mutual_interest',createdAt:now,updatedAt:now});}
      if(state==='missing')await mut('runtimeFixture:remove',{id:mode==='matchmaker'?f.ids[1]:f.flowId});
      if(state==='legacy') {if(mode==='matchmaker')await mut('runtimeFixture:clear',{id:f.matchId,fields:['maleMatchmakerApprovalAt','femaleMatchmakerApprovalAt']});else {await mut('runtimeFixture:clear',{id:f.flowId,fields:['requesterExplicitFinalAt','recipientExplicitFinalAt']});}}
      if(state==='denied')await edit(f.interestId,{adminStatus:'declined'});
      if(state==='revoked'){if(mode==='matchmaker')await edit(f.matchId,{matchmakerWithdrawnAt:Date.now(),status:'closed'});else if(mode==='female')await edit(f.interestId,{femaleWorkflow:{...snap.interest.femaleWorkflow,state:'revoked'}});else await edit(f.interestId,{status:'withdrawn'});}
      if(state==='declined')await edit(f.flowId,{recipientFinalApproval:'declined'});
      for(const who of [0,1]) {let d;try{d=await dto(f,who);}catch(e){if(state==='missing'){report.checks.push({mode,state,who,failClosedError:true});continue;}throw e;}assert(!d?.approvalNote,mode+' '+state+' must not promise approval');assert(!JSON.stringify(d).includes('5550100999'));report.checks.push({mode,state,who,neutral:true});}
      if(state!=='legacy') {const {context,page}=await pageFor(f,0,390,mode==='female'?'token':'portal');await page.waitForTimeout(1000);await expect(page.getByText(both,{exact:true})).toHaveCount(0);if(state==='closed')await page.screenshot({path:path.join(evidence,mode+'-closed.png'),fullPage:true});await context.close();}
    }
    // Legacy recovery uses real authorization, real UI, and persisted explicit decision evidence.
    for(const entry of ['portal','token']) for(const approved of [false,true]) {
      const f=await seed('female');await edit(f.flowId,{recipientFinalApproval:'approved'});
      const d=await dto(f,0);assert.equal(d.connectionNotice,'unconfirmed');assert.equal(d.ownAction,'review');
      const {context,page}=await pageFor(f,0,390,entry);await expect(page.getByRole('button',{name:'Approve',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Decline',exact:true})).toBeVisible();
      await page.getByRole('button',{name:approved?'Approve':'Decline',exact:true}).click();
      if(!approved){await page.getByLabel('Reason (required)').fill('Synthetic legacy decline');await page.getByRole('button',{name:'Continue with reason',exact:true}).click();}
      await expect.poll(async()=> (await dto(f,0)).ownDecision).toBe(approved?'approved':'declined');
      await page.screenshot({path:path.join(evidence,'legacy-'+entry+'-'+approved+'.png'),fullPage:true});report.checks.push({legacyRecovery:true,entry,approved,persisted:true});await context.close();
    }
    for(const entry of ['portal','token']) for(const who of [0,1]) {
      const f=await seed('female');const now=Date.now();const other=await insert('registrations',{name:'Synthetic other',gender:who===0?'male':'female',age:30,maritalStatus:'single',education:'Test',job:'Test',email:randomUUID()+'@example.invalid',phone:'5550100999',status:'approved',createdAt:now});
      await insert('matches',{maleRegistrationId:who===0?other:f.ids[0],femaleRegistrationId:who===0?f.ids[1]:other,status:'reviewing',interestType:'mutual_interest',createdAt:now,updatedAt:now});
      const {context,page}=await pageFor(f,who,390,entry);await expect(page.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Decline',exact:true}).click();await page.getByLabel('Reason (required)').fill('Synthetic unavailable decline');await page.getByRole('button',{name:'Continue with reason',exact:true}).click();
      await expect.poll(async()=> (await query('runtimeFixture:snapshot',{interestId:f.interestId})).interest.status).toBe('declined');report.checks.push({unavailableRecovery:true,entry,who,persisted:true});await context.close();
    }
    // Synthetic grant seeded directly: no external-share issuance or actual bearer is used.
    {const now=Date.now(), token=randomBytes(32).toString('hex');const owner=await insert('registrations',{name:'PRIVATE_SYNTHETIC_NAME',publicApplicantNumber:338,applicantNumber:340,gender:'male',age:31,maritalStatus:'single',education:'PRIVATE_COLLEGE',job:'PRIVATE_JOB',email:'private-synthetic@example.invalid',phone:'5550100777',shareableBio:'PRIVATE_BIO',status:'approved',profileCompletionStatus:'completed',createdAt:now});
      const grant=await insert('externalProfileShares',{ownerRegistrationId:owner,tokenHash:hash(token),createdAt:now,expiresAt:now+604800000,ownerConsentConfirmed:true});
      const read=()=>query('externalProfileShares:read',{adminSecret:'final7590-test-only',tokenHash:hash(token)});
      assert.deepEqual(await read(),{expiresAt:now+604800000,profile:{age:31,gender:'male',prayerCommitment:null}});
      await assert.rejects(query('externalProfileShares:read',{tokenHash:hash(token)}));
      const response=await fetch('http://127.0.0.1:3759/external-share/'+token),html=await response.text();assert.equal(response.status,200);assert(html.includes('<dd>31</dd>'));for(const privateValue of ['PRIVATE_SYNTHETIC_NAME','PRIVATE_COLLEGE','PRIVATE_JOB','PRIVATE_BIO','private-synthetic@example.invalid','5550100777'])assert(!html.includes(privateValue));
      for(const [k,v] of [['cache-control','private, no-store, max-age=0'],['referrer-policy','no-referrer'],['x-content-type-options','nosniff'],['x-robots-tag','noindex, nofollow, noarchive']])assert.equal(response.headers.get(k),v);assert(response.headers.get('content-security-policy').includes("default-src 'none'"));
      const context=await browser.newContext({viewport:{width:390,height:850}});const page=await context.newPage();await page.goto('http://127.0.0.1:3759/external-share/'+token);await page.screenshot({path:path.join(evidence,'external-share.png'),fullPage:true});await context.close();
      const unavailable=[];for(const state of ['unknown','malformed','expired','revoked','wrong-owner']) {let t=token;if(state==='unknown')t='b'.repeat(64);if(state==='malformed')t='invalid';if(state==='expired')await edit(grant,{createdAt:now-604800001,expiresAt:now-1});if(state==='revoked')await edit(grant,{createdAt:now,expiresAt:now+604800000,consentRevokedAt:now});if(state==='wrong-owner'){await mut('runtimeFixture:clear',{id:grant,fields:['consentRevokedAt']});await edit(grant,{ownerRegistrationId:(await seed('male')).ids[0]});}const r=await fetch('http://127.0.0.1:3759/external-share/'+t);assert.equal(r.status,404);unavailable.push(await r.text());}assert(unavailable.every(s=>s===unavailable[0]));await fs.writeFile(path.join(evidence,'external-share-http.json'),JSON.stringify({status:response.status,headers:Object.fromEntries(response.headers),html,uniform404:true,states:['unknown','malformed','expired','revoked','wrong-owner']},null,2));report.checks.push({externalShare:true,synthetic338:true,minimalProjection:true,headers:true,uniform404:true});}

console.log('RUNTIME PASS',report.checks.length);
  } finally {if(browser)await browser.close();const nextExited=next.exitCode === null ? once(next,'exit') : Promise.resolve();next.kill('SIGTERM');await nextExited;}
} finally {await stop();await fs.writeFile(path.join(evidence,'runtime-report.json'),JSON.stringify({...report,work,finishedAt:new Date().toISOString()},null,2));}
