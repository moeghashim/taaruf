// Actual Convex runtime acceptance; oracle: task7165's literal three-withdrawal contract.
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
const work = await fs.mkdtemp(path.join(root, '.test7544-runtime-'));
const version = 'precompiled-2026-11-21-cf39368';
const binary = path.join(work, 'bin/convex-local-backend');
const app = path.join(work, 'app');
const url = 'http://127.0.0.1:47165';
const name = `withdrawal7165-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node .test7544/runtime.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: 'Omar7547/7549: required private reasons, no withdrawals; R1 exact pause receipts; original privacy and atomicity contract', checks: [] };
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
  server = spawn(binary, ['--interface','127.0.0.1','--port','47165','--site-proxy-port','47166','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')], {cwd:work, env, stdio:['ignore',log.fd,log.fd]});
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
const fixtureSource = "import {internalMutation,internalQuery} from './_generated/server';\nimport {v} from 'convex/values';\nexport const seed=internalMutation({args:{prefix:v.string()},handler:async(ctx,{prefix})=>{\n for(const e of await ctx.db.query('events').collect())if(e.interestSubmissionsEnabled)await ctx.db.patch(e._id,{interestSubmissionsEnabled:false});\n const now=Date.now(),event=await ctx.db.insert('events',{title:'Synthetic',eventCode:prefix,eventMonth:'2026-11',series:'1plus1_match',location:'Test',startsAt:now-3600000,endsAt:now-1800000,status:'completed',maleCapacity:10,femaleCapacity:10,interestSubmissionsEnabled:true,interestSubmissionClosesAt:now+3600000,createdAt:now,updatedAt:now});\n const people=[],sessions=[];\n for(const [i,gender] of ['male','female','male','female'].entries()){\n const id=await ctx.db.insert('registrations',{name:['Brother Alpha','Sister Private','Brother Beta','Other Sister'][i],publicApplicantNumber:now+i,gender,age:30,maritalStatus:'single',education:'College',job:'Engineer',email:prefix+i+'@example.invalid',phone:'555010'+i,status:'approved',profileCompletionStatus:'completed',createdAt:now});people.push(id);sessions.push(prefix+'session'+i);\n await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:sessions[i],createdAt:now,expiresAt:now+86400000});\n await ctx.db.insert('eventRegistrations',{eventId:event,registrationId:id,gender,registrationStatus:'approved',confirmationStatus:'confirmed',attendanceStatus:'attended',eligibilityStatus:'approved_member',createdAt:now,updatedAt:now});\n await ctx.db.insert('eventAttendees',{eventId:event,registrationId:id,addedAt:now});\n }return {event,people,sessions};}});\nexport const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>ctx.db.patch(a.id,a.patch)});\nexport const insert=internalMutation({args:{table:v.string(),value:v.any()},handler:async(ctx,a)=>ctx.db.insert(a.table,a.value)});\nexport const snapshot=internalQuery({args:{},handler:async(ctx)=>{const result={};for(const table of ['registrations','applicantSessions','events','eventRegistrations','interests','matches','privateDecisionNotes','interestFlows','interestFlowEvents','femaleWorkflowDeliveries','femaleWorkflowOutbox','matchmakerNotifications','eventInterestWithdrawals','settings'])result[table]=await ctx.db.query(table).collect();return result;}});\n";
try {
  // A nonempty work directory may contain the downloaded executable only, never a reused DB.
  await fs.mkdir(work,{recursive:true});
  assert.equal(process.platform, 'darwin', 'this pinned runner requires macOS arm64');
  assert.equal(process.arch, 'arm64');
  const artifact = `https://github.com/get-convex/convex-backend/releases/download/${version}/convex-local-backend-aarch64-apple-darwin.zip`;
  command('curl', ['--fail','--location','--max-time','60','--silent','--show-error',artifact,'-o',path.join(work,'backend.zip')]);
  command('unzip', ['-q',path.join(work,'backend.zip'),'-d',path.join(work,'bin')]);
  await fs.chmod(binary, 0o700);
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
  await apiFetch('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:'withdrawal-test-only'}]});
  report.isolation={freshDatabase:true,bind:'127.0.0.1',inheritedEnvironment:Object.keys(env),initialEnvironmentEmpty:true,onlyBackendVariable:'ATTENDANCE_ADMIN_SECRET (synthetic)',beaconDisabled:true,actionFetchProxy:'http://127.0.0.1:1 (deny outbound)',credentials:'fresh random instance secret; synthetic admin/session values only',productionConfigurationRead:false};
  command(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable'],app);
  const client=new ConvexHttpClient(url); client.setAdminAuth(adminKey);
  const mut=(n,a={})=>client.mutation(makeFunctionReference(n),a,{skipQueue:true});
  const query=(n,a={})=>client.query(makeFunctionReference(n),a);
  const snapshot=()=>query('runtimeFixture:snapshot');
  assert.equal((await snapshot()).registrations.length,0);
  report.checks.push('fresh deployed schema contains zero applicants before seeding');
  const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
  const insert=(table,value)=>mut('runtimeFixture:insert',{table,value});
  const adminSecret='withdrawal-test-only';
  const reason='PRIVATE_7544 <script>window.privateLeak=true</script>';
  const note=()=>({decisionNote:'  '+reason+'  ',decisionRequestId:randomUUID()});
  const history=(target)=>query('privateDecisionNotes:forSelection',{adminSecret,...target});
  async function unchangedFailure(fn,pattern){const before=await snapshot();await assert.rejects(fn,pattern);assert.deepEqual(await snapshot(),before);}
  async function setup(female=false,review=true){
    const f=await mut('runtimeFixture:seed',{prefix:randomUUID()});
    const to=female?0:1,from=1-to;
    const p=(await snapshot()).registrations.find(p=>p._id===f.people[to]);
    const {interestId}=await mut('applicantInterests:submitInterestNumber',{sessionHash:f.sessions[from],expectedEventId:f.event,applicantNumber:p.publicApplicantNumber,photoConsent:'no'});
    f.interestId=interestId;f.female=female;
    if(female&&review)await mut('femaleInterestWorkflow:createReview',{adminSecret,interestId,reviewTokenHash:createHash('sha256').update('a'.repeat(64)).digest('hex')});
    f.open=()=>female?mut('femaleInterestWorkflow:respond',{sessionHash:f.sessions[0],interestId,decision:'accept'}):mut('applicantInterests:respondToInbound',{sessionHash:f.sessions[1],interestId,decision:'accept'});
    f.release=async()=>{await f.open();for(const actor of [0,1]){if(female)await mut('femaleInterestWorkflow:'+(actor===0?'brotherFinal':'confirm'),{sessionHash:f.sessions[actor],interestId,...(actor===0?{approved:true}:{confirmed:true})});else await mut('applicantInterests:giveFinalApproval',{adminSecret,sessionHash:f.sessions[actor],interestId,approved:true});}f.matchId=(await snapshot()).interests.find(r=>r._id===interestId).matchId;await mut('matches:updateStatus',{adminSecret,id:f.matchId,status:'contact_shared'});};
    return f;
  }
  async function privacy(f){
    for(const sessionHash of f.sessions){
      for(const name of ['applicantInterests:getDashboard','femaleInterestWorkflow:getDashboard','matchmakerMatching:getMine'])assert(!JSON.stringify(await query(name,{sessionHash})).includes(reason),name+' leaked');
    }
    const s=await snapshot();delete s.privateDecisionNotes;assert(!JSON.stringify(s).includes(reason),'generic tables/outboxes leaked');
    for(const secret of [undefined,'wrong'])await assert.rejects(()=>query('privateDecisionNotes:forSelection',{interestId:f.interestId,...(secret?{adminSecret:secret}:{})}),/Unauthorized/);
  }
  for(const female of [false,true])for(const stage of ['initial','final0','final1']){
    const f=await setup(female);if(stage!=='initial')await f.open();const actor=stage==='initial'?(female?0:1):Number(stage.slice(-1));
    const n=note(),base={sessionHash:f.sessions[actor],interestId:f.interestId};
    const name=female?'femaleInterestWorkflow:'+(stage==='initial'?'respond':actor===0?'brotherFinal':'confirm'):'applicantInterests:'+(stage==='initial'?'respondToInbound':'giveFinalApproval');
    const decision=stage==='initial'?{decision:'decline'}:female&&actor===1?{confirmed:false}:{approved:false};
    const act=input=>mut(name,{...base,...decision,...input});
    for(const decisionNote of [undefined,'',' \n ','x'.repeat(2001)])await unchangedFailure(()=>act(decisionNote===undefined?{}:{decisionNote}));
    await unchangedFailure(()=>mut(name,{...base,sessionHash:f.sessions[2],...decision,...n}));
    await act(n);const s=await snapshot();await act(n);assert.deepEqual(await snapshot(),s);
    const h=await history({interestId:f.interestId});assert.equal(h.length,1);assert.equal(h[0].note,reason);assert.equal(h[0].authorRegistrationId,f.people[actor]);assert.equal(h[0].stage,stage==='initial'?'initial':'final');
    await privacy(f);report.checks.push(`LIVE declines femaleOrigin=${female} stage=${stage}: missing/empty/whitespace/oversize and outsider rollback; trimmed reason, exact retry, actor/stage and participant/outbox privacy`);
  }
  for(const female of [false,true])for(const actor of [0,1]){
    const f=await setup(female);await f.release();const base={sessionHash:f.sessions[actor],interestId:f.interestId};
    for(const decisionNote of [undefined,'',' \n ','x'.repeat(2001)])for(const name of ['matches:setPausedForApplicant','applicantInterests:closeConnection'])await unchangedFailure(()=>mut(name,{...base,...(name.startsWith('matches')?{paused:true}:{}),...(decisionNote===undefined?{}:{decisionNote})}));
    await mut('matches:setPausedForApplicant',{sessionHash:f.sessions[1-actor],interestId:f.interestId,paused:true,...note()});
    const accepted={...base,paused:true,...note()};await mut('matches:setPausedForApplicant',accepted);
    await mut('matches:setPausedForApplicant',{...base,paused:false});let s=await snapshot();await mut('matches:setPausedForApplicant',accepted);assert.deepEqual(await snapshot(),s);
    const repeated={...base,paused:true,...note()};await mut('matches:setPausedForApplicant',repeated);await mut('matches:setPausedForApplicant',{...base,paused:false});
    const close={...base,...note()};await mut('applicantInterests:closeConnection',close);s=await snapshot();await mut('applicantInterests:closeConnection',close);await mut('matches:setPausedForApplicant',accepted);assert.deepEqual(await snapshot(),s);
    await unchangedFailure(()=>mut('matches:setPausedForApplicant',{...accepted,decisionNote:'changed'}),/Decision request already used/);
    await unchangedFailure(()=>mut('matches:setPausedForApplicant',{...accepted,sessionHash:f.sessions[2]}));
    await unchangedFailure(()=>mut('matches:setPausedForApplicant',{...accepted,decisionRequestId:randomUUID()}));
    assert.equal((await history({interestId:f.interestId})).length,4);assert.deepEqual(await history({interestId:f.interestId}),await history({matchId:f.matchId}));
    const alias=await insert('interests',{fromRegistrationId:f.people[1],toRegistrationId:f.people[0],eventId:f.event,source:'platform_submission',visibility:'admin_actionable',status:'closed',canonicalInterestId:f.interestId,matchId:f.matchId,createdAt:Date.now(),updatedAt:Date.now()});assert.deepEqual(await history({interestId:alias}),await history({interestId:f.interestId}));
    await privacy(f);report.checks.push(`LIVE pause/close femaleOrigin=${female} actor=${actor}: all blank/oversize rollback, accepted no-op receipt survives resume/closure, distinct pauses append, changed-payload/outsider/new-after-close denied, interest/match/alias history equal`);
  }
  for(const female of [false,true]){
    const f=await setup(female,false),base={sessionHash:f.sessions[female?1:0],interestId:f.interestId};
    const before=(await snapshot()).privateDecisionNotes.length;
    await unchangedFailure(()=>mut('applicantInterests:withdrawOutbound',{...base,...note()}));
    await mut('applicantInterests:withdrawOutbound',base);const s=await snapshot();await mut('applicantInterests:withdrawOutbound',base);assert.deepEqual(await snapshot(),s);assert.equal(s.privateDecisionNotes.length,before);assert.equal(s.interests.find(r=>r._id===f.interestId).status,'withdrawn');assert.equal(s.eventInterestWithdrawals.find(r=>r.registrationId===f.people[female?1:0]).count,1);
    report.checks.push(`LIVE regular withdrawal femaleOrigin=${female}: no reason, note fields rejected, zero notes, retry unchanged, event count exactly one`);
  }
  for(const actor of [0,1])for(const released of [false,true]){
    const f=await mut('runtimeFixture:seed',{prefix:randomUUID()});
    const matchId=await mut('matches:create',{adminSecret,maleRegistrationId:f.people[0],femaleRegistrationId:f.people[1]});
    await mut('matchmakerMatching:prepareEmailActivation',{});const settings=(await snapshot()).settings.find(r=>r.key==='matchmakerEmailActivationAt');await edit(settings._id,{value:String(Date.now()-1000)});
    for(const sessionHash of f.sessions.slice(0,2))await mut('matchmakerMatching:setConsent',{sessionHash,optedIn:true});
    await mut('matchmakerMatching:present',{adminSecret,matchId,emailReady:true});
    if(released){for(const sessionHash of f.sessions.slice(0,2))await mut('matchmakerMatching:approve',{sessionHash,matchId});await mut('matchmakerMatching:releaseContacts',{adminSecret,matchId});}
    const base={sessionHash:f.sessions[actor],matchId};const n=note();
    if(released){
      for(const decisionNote of [undefined,'',' \n ','x'.repeat(2001)])await unchangedFailure(()=>mut('matchmakerMatching:followup',{...base,status:'not_proceeding',...(decisionNote===undefined?{}:{decisionNote})}));
      await mut('matchmakerMatching:followup',{...base,status:'not_proceeding',...n});let s=await snapshot();await mut('matchmakerMatching:followup',{...base,status:'not_proceeding',...n});assert.deepEqual(await snapshot(),s);
      await mut('matchmakerMatching:followup',{...base,status:'not_proceeding',...note()});assert.equal((await history({matchId})).length,2);assert.equal((await snapshot()).matches.find(r=>r._id===matchId).status,'contact_shared');
    }else{await unchangedFailure(()=>mut('matchmakerMatching:withdraw',{...base,...n}));await mut('matchmakerMatching:withdraw',base);const s=await snapshot();await mut('matchmakerMatching:withdraw',base);assert.deepEqual(await snapshot(),s);assert.equal((await history({matchId})).length,0);}
    for(const sessionHash of f.sessions)assert(!JSON.stringify(await query('matchmakerMatching:getMine',{sessionHash})).includes(reason));const s=await snapshot();assert(!JSON.stringify({matches:s.matches,notifications:s.matchmakerNotifications}).includes(reason));
    report.checks.push(`LIVE matchmaker actor=${actor} released=${released}: ${released?'required reason, atomic rejection/replay, append, lifecycle preserved':'reason-free withdrawal, no notes, identical retry'} and participant/outbox privacy`);
  }
  const {chromium,expect}=await import('@playwright/test');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const evidence='~/.no-mistakes/evidence/01M8VP8FFD4PZ6KCX7XWS17RAA';
  const origin='http://127.0.0.1:3754';
  async function authenticate(f,actor){const token=randomUUID();const old=(await snapshot()).applicantSessions.find(s=>s.sessionHash===f.sessions[actor]);f.sessions[actor]=createHash('sha256').update(token).digest('hex');await edit(old._id,{sessionHash:f.sessions[actor]});return token;}
  async function post(route,body,token,extra={}){const r=await fetch(origin+route,{method:'POST',headers:{'content-type':'application/json',origin,...(token?{cookie:'applicant_session='+token}:{}),...extra},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
  try{
    for(const female of [false,true])for(const width of [390,1440])for(const stage of ['initial','final0','final1','pause','close']){
      const f=await setup(female);if(stage==='pause'||stage==='close')await f.release();else if(stage!=='initial')await f.open();const actor=stage==='initial'?(female?0:1):stage==='final0'?0:1,token=await authenticate(f,actor);
      const ctx=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});await ctx.addCookies([{name:'applicant_session',value:token,url:origin}]);
      const page=await ctx.newPage();await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
      const review=female&&!['pause','close'].includes(stage);await page.goto(origin+(review?'/dashboard?femaleReview=':'/me?connection=')+f.interestId+(review?'&reviewToken='+'a'.repeat(64):'#applicant-interests'));
      const label=stage==='pause'?'Pause':stage==='close'?'Close Connection':stage!=='initial'&&!female?'Decline After Bio':'Decline';const decline=page.getByRole('button',{name:label,exact:true});page.on('dialog',d=>d.accept());await decline.first().click();
      const dialog=page.getByRole('dialog');await dialog.waitFor();await expect(dialog.locator('p').first()).toHaveCSS('color','rgb(31, 41, 55)');assert((await dialog.innerText()).includes('Your answer is visible only to our admins, never to the other participant. It helps us suggest more suitable profiles in the future.'));
      const submit=dialog.getByRole('button',{name:'Continue with reason',exact:true});assert(await submit.isDisabled());await dialog.getByLabel('Reason (required)').fill('   ');assert(await submit.isDisabled());
      await dialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal((await history({interestId:f.interestId})).length,0);
      await decline.first().click();await dialog.getByLabel('Reason (required)').fill('  '+reason+'  ');await page.screenshot({path:evidence+`/live-prompt-${female?'female-origin':'male-origin'}-${stage}-${width}.png`,fullPage:true});await submit.click();
      for(let i=0;i<50&&(await history({interestId:f.interestId})).length===0;i++)await new Promise(r=>setTimeout(r,100));assert.equal((await history({interestId:f.interestId}))[0]?.note,reason);
      assert.equal(await page.evaluate(()=>Object.hasOwn(window,'privateLeak')),false);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await ctx.close();report.checks.push(`LIVE real Next+Convex browser ${female?'brother':'sister'} ${stage} width=${width}: privacy assurance, required/whitespace guard, Cancel no persistence, submit stores trimmed note`);
      for(const decisionNote of [undefined,'','   ']){const r=await post('/api/applicant/interests',{action:'respond',interestId:f.interestId,decision:'decline',...(decisionNote===undefined?{}:{decisionNote})},token);assert.equal(r.status,400);assert(!JSON.stringify(r).includes(reason));}
      const denied=await post('/api/admin/bridge',{kind:'query',name:'privateDecisionNotes.forSelection',args:{interestId:f.interestId}},token);assert.equal(denied.status,401);
      const adminCookie=createHash('sha256').update('synthetic-adminsynthetic-salt').digest('hex');const h=await post('/api/admin/bridge',{kind:'query',name:'privateDecisionNotes.forSelection',args:{interestId:f.interestId}},null,{cookie:'admin_token='+adminCookie});assert.equal(h.status,200);assert.equal(h.body.result[0].note,reason);
      const cross=await post('/api/admin/bridge',{kind:'query',name:'privateDecisionNotes.forSelection',args:{interestId:f.interestId}},null,{cookie:'admin_token='+adminCookie,origin:'http://other.invalid'});assert.equal(cross.status,403);
      if(!female&&width===1440&&stage==='initial'){
        const adminCtx=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});await adminCtx.addCookies([{name:'admin_token',value:adminCookie,url:origin}]);const adminPage=await adminCtx.newPage();await adminPage.goto(origin+'/admin/workbench');await adminPage.getByLabel('Select interest',{exact:true}).selectOption(f.interestId);const region=adminPage.getByRole('region',{name:'Private participant reasons'}).first();await region.waitFor();await expect(region).toContainText(reason);assert.equal(await adminPage.evaluate(()=>Object.hasOwn(window,'privateLeak')),false);await adminPage.screenshot({path:evidence+'/live-admin-history.png',fullPage:true});await adminCtx.close();
      }
      report.checks.push(`LIVE HTTP private history: participant cookie denied, admin cookie succeeds, foreign origin denied; blank decline HTTP 400, no reason echo (${female}/${width})`);
    }
  }finally{await browser.close();}
  report.verdict='pass';
} catch(e) {
  report.verdict='incomplete';report.error=String(e).replaceAll(adminKey || secret,'[redacted]');process.exitCode=1;
} finally {
  await stop();
  await fs.rm(work,{recursive:true,force:true});
  await assert.rejects(fs.access(work));
  await assert.rejects(fetch(url+'/instance_name'));
  report.finishedAt=new Date().toISOString();
  report.cleanup={backendStopped:true,temporaryDatabaseBinaryAndCopiedBackendRemoved:true};
  await fs.mkdir(path.join(root,'evidence'),{recursive:true});
  await fs.writeFile('~/.no-mistakes/evidence/01M8VP8FFD4PZ6KCX7XWS17RAA/runtime.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
