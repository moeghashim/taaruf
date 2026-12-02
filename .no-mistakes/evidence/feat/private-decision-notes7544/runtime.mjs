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
const evidence='~/.no-mistakes/evidence/01M8VRCQGZFNYXY9M0DBZTFNC3';
const work = await fs.mkdtemp(path.join(root, '.decision-runtime7544-'));
const version = 'precompiled-2026-11-21-cf39368';
const binary = path.join(work, 'bin/convex-local-backend');
const app = path.join(work, 'app');
const url = 'http://127.0.0.1:47544';
const name = `withdrawal7165-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node ops/withdrawal7165-runtime.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: 'Required trimmed decision reasons; withdrawals excluded; private admin history; actor-scoped exact replay', checks: [] };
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
  server = spawn(binary, ['--interface','127.0.0.1','--port','47544','--site-proxy-port','47545','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')], {cwd:work, env, stdio:['ignore',log.fd,log.fd]});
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
const fixtureSource = await fs.readFile(path.join(root,".validation7544/fixture.ts"),"utf8");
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
  await apiFetch('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:'synthetic-private-admin'}]});
  report.isolation={freshDatabase:true,bind:'127.0.0.1',inheritedEnvironment:Object.keys(env),initialEnvironmentEmpty:true,onlyBackendVariable:'ATTENDANCE_ADMIN_SECRET (synthetic)',beaconDisabled:true,actionFetchProxy:'http://127.0.0.1:1 (deny outbound)',credentials:'fresh random instance secret; synthetic admin/session values only',productionConfigurationRead:false};
  command(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable'],app);
  const client=new ConvexHttpClient(url);client.setAdminAuth(adminKey);
  const publicClient=new ConvexHttpClient(url);
  const mut=(n,a={})=>client.mutation(makeFunctionReference(n),a,{skipQueue:true});
  const query=(n,a={})=>publicClient.query(makeFunctionReference(n),a);
  const snapshot=()=>client.query(makeFunctionReference('runtimeFixture:snapshot'),{});
  const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
  const secretArgs={adminSecret:'synthetic-private-admin'};
  const history=(interestId,matchId)=>query('privateDecisionNotes:forSelection',{...secretArgs,...(interestId?{interestId}:{}),...(matchId?{matchId}:{})});
  const privateText='PRIVATE_SYNTHETIC_7544 <script>window.privateLeak=true</script>';
  const note=(tag)=>({decisionNote:'  '+privateText+'  ',decisionRequestId:'synthetic-request-'+tag});
  async function world(female=false){const w=await mut('runtimeFixture:seed',{prefix:randomUUID()});w.session=i=>w.prefix+'-'+i;w.interestId=await mut('interests:create',{...secretArgs,fromRegistrationId:w.people[female?1:0],toRegistrationId:w.people[female?0:1],eventId:w.event,source:'admin_entered'});return w;}
  async function open(w,female=false){if(female){await mut('femaleInterestWorkflow:createReview',{...secretArgs,interestId:w.interestId,reviewTokenHash:'a'.repeat(64)});await mut('femaleInterestWorkflow:respond',{sessionHash:w.session(0),interestId:w.interestId,decision:'accept'});}else await mut('applicantInterests:respondToInbound',{sessionHash:w.session(1),interestId:w.interestId,decision:'accept'});}
  async function release(w,female=false){await open(w,female);if(female){await mut('femaleInterestWorkflow:brotherFinal',{sessionHash:w.session(0),interestId:w.interestId,approved:true});await mut('femaleInterestWorkflow:confirm',{sessionHash:w.session(1),interestId:w.interestId,confirmed:true});}else for(const i of [0,1])await mut('applicantInterests:giveFinalApproval',{...secretArgs,sessionHash:w.session(i),interestId:w.interestId,approved:true});w.matchId=(await snapshot()).interests.find(x=>x._id===w.interestId).matchId;await mut('matches:updateStatus',{...secretArgs,id:w.matchId,status:'contact_shared'});}
  async function invalidAtomic(call){for(const decisionNote of [undefined,'',' \n ','x'.repeat(2001)]){const before=await snapshot();await assert.rejects(()=>call(decisionNote===undefined?{}:{decisionNote}));assert.deepEqual(await snapshot(),before);}}
  async function privacy(w){for(const i of [0,1,2])for(const n of ['applicantInterests:getDashboard','femaleInterestWorkflow:getDashboard','matchmakerMatching:getMine'])assert.ok(!JSON.stringify(await query(n,{sessionHash:w.session(i)})).includes(privateText));const s=await snapshot();delete s.privateDecisionNotes;assert.ok(!JSON.stringify(s).includes(privateText));for(const adminSecret of [undefined,'wrong'])await assert.rejects(()=>query('privateDecisionNotes:forSelection',{interestId:w.interestId,adminSecret}));}
  for(const direction of ['male_initial','male_final_brother','male_final_sister','female_initial','female_final_brother','female_final_sister']){
   const female=direction.startsWith('female'),initial=direction.endsWith('initial'),actor=initial?(female?0:1):direction.endsWith('brother')?0:1,w=await world(female);
   if(female)await mut('femaleInterestWorkflow:createReview',{...secretArgs,interestId:w.interestId,reviewTokenHash:'a'.repeat(64)});
   if(!initial)await open(w,female);
   const decline=input=>female?initial?mut('femaleInterestWorkflow:respond',{sessionHash:w.session(0),interestId:w.interestId,reviewTokenHash:'a'.repeat(64),decision:'decline',...input}):mut(actor===0?'femaleInterestWorkflow:brotherFinal':'femaleInterestWorkflow:confirm',{sessionHash:w.session(actor),interestId:w.interestId,...(actor===0?{approved:false}:{confirmed:false}),...input}):mut(initial?'applicantInterests:respondToInbound':'applicantInterests:giveFinalApproval',{sessionHash:w.session(actor),interestId:w.interestId,...(initial?{decision:'decline'}:{approved:false}),...input});
   await invalidAtomic(decline);await decline(note(direction));await decline(note(direction));const h=await history(w.interestId);assert.equal(h.length,1);assert.equal(h[0].note,privateText);assert.equal(h[0].authorRegistrationId,w.people[actor]);assert.equal(h[0].stage,initial?'initial':'final');await privacy(w);report.checks.push({scenario:direction,result:'pass',history:h});
  }
  for(const female of [false,true])for(const actor of [0,1]){
   const w=await world(female);await release(w,female);const pause=input=>mut('matches:setPausedForApplicant',{sessionHash:w.session(actor),interestId:w.interestId,paused:true,...input}),close=input=>mut('applicantInterests:closeConnection',{sessionHash:w.session(actor),interestId:w.interestId,...input});await invalidAtomic(pause);await invalidAtomic(close);
   await mut('matches:setPausedForApplicant',{sessionHash:w.session(1-actor),interestId:w.interestId,paused:true,...note('counterpart-'+randomUUID())});const n=note('noop-'+randomUUID());await pause(n);await mut('matches:setPausedForApplicant',{sessionHash:w.session(actor),interestId:w.interestId,paused:false});let before=await snapshot();await pause(n);assert.deepEqual(await snapshot(),before);
   await assert.rejects(()=>pause({...n,decisionNote:'different reason'}));await assert.rejects(()=>mut('matches:setPausedForApplicant',{sessionHash:w.session(2),interestId:w.interestId,paused:true,...n}));assert.deepEqual(await snapshot(),before);
   await pause(note('second-'+randomUUID()));await close(note('close-'+randomUUID()));before=await snapshot();await pause(n);assert.deepEqual(await snapshot(),before);await assert.rejects(()=>pause(note('fresh-'+randomUUID())));assert.deepEqual(await history(w.interestId),await history(null,w.matchId));assert.equal((await history(w.interestId)).length,4);await privacy(w);report.checks.push({scenario:`pause/close femaleOrigin=${female} actor=${actor}`,result:'pass',matchStatus:'closed',historyCount:4,retryAfterResumeAndClose:'unchanged'});
  }
  for(const female of [false,true]){const w=await world(female);await mut('applicantInterests:withdrawOutbound',{sessionHash:w.session(female?1:0),interestId:w.interestId});assert.equal((await snapshot()).interests.find(x=>x._id===w.interestId).status,'withdrawn');assert.equal((await history(w.interestId)).length,0);report.checks.push({scenario:'reason-free regular withdrawal femaleOrigin='+female,result:'pass'});}
  for(const actor of [0,1])for(const released of [false,true]){
   const w=await mut('runtimeFixture:seed',{prefix:randomUUID()});w.session=i=>w.prefix+'-'+i;const matchId=await mut('matches:create',{...secretArgs,maleRegistrationId:w.people[0],femaleRegistrationId:w.people[1]});
   for(const i of [0,1])await mut('matchmakerMatching:setConsent',{sessionHash:w.session(i),optedIn:true});await mut('matchmakerMatching:present',{...secretArgs,matchId});
   if(released){for(const i of [0,1])await mut('matchmakerMatching:approve',{sessionHash:w.session(i),matchId});await mut('matchmakerMatching:releaseContacts',{...secretArgs,matchId});const call=input=>mut('matchmakerMatching:followup',{sessionHash:w.session(actor),matchId,status:'not_proceeding',...input});await invalidAtomic(call);const args=note('mm-'+randomUUID());await call(args);await call(args);assert.equal((await history(null,matchId)).length,1);assert.equal((await snapshot()).matches.find(x=>x._id===matchId).status,'contact_shared');}
   else{await mut('matchmakerMatching:withdraw',{sessionHash:w.session(actor),matchId});assert.equal((await history(null,matchId)).length,0);}
   for(const i of [0,1,2])assert.ok(!JSON.stringify(await query('matchmakerMatching:getMine',{sessionHash:w.session(i)})).includes(privateText));report.checks.push({scenario:`matchmaker actor=${actor} released=${released}`,result:'pass'});
  }
  const {chromium}=await import('@playwright/test');
  const nextLog=await fs.open(path.join(work,'next.log'),'a');
  const next=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','3754'],{cwd:root,env:{...env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_CONVEX_URL:url,CONVEX_URL:url,ATTENDANCE_ADMIN_SECRET:'synthetic-private-admin',ADMIN_PASSWORD:'synthetic-admin',ADMIN_TOKEN_SALT:'synthetic-salt'},stdio:['ignore',nextLog.fd,nextLog.fd]});
  await nextLog.close();let browser;
  try{
   for(let i=0;i<240;i++){if(next.exitCode!==null)throw new Error('Next exited '+next.exitCode);try{if((await fetch('http://127.0.0.1:3754')).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));if(i===239)throw new Error('Next startup timeout');}
   browser=await chromium.launch({channel:'chrome',headless:true});
   for(const width of [390,1440]){
    const w=await world();const token=randomBytes(32).toString('hex');await mut('runtimeFixture:session',{registrationId:w.people[1],sessionHash:createHash('sha256').update(token).digest('hex')});
    const ctx=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});await ctx.addCookies([{name:'applicant_session',value:token,url:'http://127.0.0.1:3754'}]);const page=await ctx.newPage();
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await page.goto('http://127.0.0.1:3754/me?connection='+w.interestId+'#applicant-interests');await page.getByRole('button',{name:'Decline',exact:true}).click();await page.getByRole('dialog').waitFor();assert.ok(await page.getByRole('button',{name:'Continue with reason',exact:true}).isDisabled());await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal((await history(w.interestId)).length,0);
    await page.getByRole('button',{name:'Decline',exact:true}).click();await page.getByLabel('Reason (required)').fill('   ');assert.ok(await page.getByRole('button',{name:'Continue with reason',exact:true}).isDisabled());await page.getByLabel('Reason (required)').fill('  '+privateText+'  ');await page.screenshot({path:path.join(evidence,'live-prompt-'+width+'.png'),fullPage:true});await page.getByRole('button',{name:'Continue with reason',exact:true}).click();
    for(let i=0;i<50;i++){if((await history(w.interestId)).length===1)break;await new Promise(r=>setTimeout(r,100));}assert.equal((await history(w.interestId))[0].note,privateText);assert.ok(!await page.locator('body').innerText().then(x=>x.includes(privateText)));
    const api=await ctx.request.get('http://127.0.0.1:3754/api/applicant/me');assert.equal(api.status(),200);assert.ok(!(await api.text()).includes(privateText));
    const unauth=await ctx.request.post('http://127.0.0.1:3754/api/admin/bridge',{data:{kind:'query',name:'privateDecisionNotes.forSelection',args:{interestId:w.interestId}}});assert.equal(unauth.status(),401);
    await ctx.addCookies([{name:'admin_token',value:createHash('sha256').update('synthetic-adminsynthetic-salt').digest('hex'),url:'http://127.0.0.1:3754'}]);
    const admin=await ctx.request.post('http://127.0.0.1:3754/api/admin/bridge',{headers:{Origin:'http://127.0.0.1:3754'},data:{kind:'query',name:'privateDecisionNotes.forSelection',args:{interestId:w.interestId}}});assert.equal(admin.status(),200);assert.ok((await admin.text()).includes(privateText));
    report.checks.push({scenario:'real Next browser initial decline '+width,result:'pass',cancel:'no note',whitespace:'disabled',trimmedReason:'persisted once',participantAPI:'no reason',adminBridge:'401 participant; 200 admin'});
    await ctx.close();
   }
   await browser.close();browser=undefined;
   const results=await new Promise(resolve=>{const child=spawn(process.execPath,[path.join(root,'node_modules/@playwright/test/cli.js'),'test','--config','.validation7544/browser.config.ts'],{cwd:root,env:{...env,NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);child.on('exit',code=>resolve({code,output}));});
   await fs.writeFile(path.join(evidence,'browser-matrix.log'),results.output);assert.equal(results.code,0,results.output);report.checks.push({scenario:'intercepted browser matrix (supporting evidence only)',result:'pass'});
  }finally{if(browser)await browser.close();if(next.exitCode===null){const done=once(next,'exit');next.kill('SIGTERM');await done;}await fs.copyFile(path.join(work,'next.log'),path.join(evidence,'next-server.log'));}
  report.verdict='pass';
} catch(e) {report.verdict='incomplete';report.error=String(e).replaceAll(adminKey || secret,'[redacted]');process.exitCode=1;
} finally {
 await stop();await fs.rm(work,{recursive:true,force:true});report.cleanup={backendStopped:true,disposableDatabaseRemoved:true};report.finishedAt=new Date().toISOString();await fs.writeFile(path.join(evidence,'live-runtime.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
