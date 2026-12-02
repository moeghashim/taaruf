// Actual local runtime; oracle: authoritative private-decision-notes7544 acceptance criteria.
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
const evidence='~/.no-mistakes/evidence/01M8W3ZARXGMY54PCY12BVYHM3';
const work = await fs.mkdtemp(path.join(root, '.progress-runtime-'));
const version = 'precompiled-2026-11-21-cf39368';
const binary = path.join(work, 'bin/convex-local-backend');
const app = path.join(work, 'app');
const url = 'http://127.0.0.1:47544';
const name = `private-decision-notes7544-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node ops/decision-runtime-test/runtime.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: 'Authoritative Omar7547/7549 scope: required private reasons; withdrawals excluded; actor-scoped replay; admin-only history', checks: [] };
let server; let frontend;
let adminKey;
function command(exe, args, cwd = root) {
  const result = spawnSync(exe, args, {cwd, env, encoding:'utf8', maxBuffer: 20 * 1024 * 1024});
  if (result.status !== 0) throw new Error(`${path.basename(exe)} failed (${result.status}): ${String(result.stderr).replaceAll(adminKey || secret, '[redacted]')}`);
  return result.stdout;
}
async function apiFetch(endpoint, body) {
  const response = await fetch(url + endpoint, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Convex '+adminKey, 'Content-Type':'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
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
const fixtureSource = "import {internalMutation,internalQuery} from './_generated/server';\nimport {v} from 'convex/values';\nexport const seed=internalMutation({args:{session0:v.string(),session1:v.string()},handler:async(ctx,a)=>{\n const now=Date.now(),people=[];\n for(const [i,gender] of ['male','female'].entries()){const id=await ctx.db.insert('registrations',{name:'Synthetic '+gender,publicApplicantNumber:9000+i,gender,age:30,maritalStatus:'single',education:'College',job:'Test',email:gender+'@example.invalid',phone:'5550100',status:'approved',profileCompletionStatus:'completed',createdAt:now});people.push(id);await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:i?a.session1:a.session0,createdAt:now,expiresAt:now+3600000});}\n const event=await ctx.db.insert('events',{title:'Synthetic',eventCode:'synthetic',eventMonth:'2026-12',series:'1plus1_match',location:'Test',startsAt:1,endsAt:2,status:'completed',maleCapacity:10,femaleCapacity:10,createdAt:now,updatedAt:now});\n const interest=await ctx.db.insert('interests',{eventId:event,fromRegistrationId:people[0],toRegistrationId:people[1],source:'admin_entered',status:'new',visibility:'admin_actionable',createdAt:now,updatedAt:now});\n const flow=await ctx.db.insert('interestFlows',{interestId:interest,fromRegistrationId:people[0],toRegistrationId:people[1],flowStatus:'awaiting_inbound_response',recipientDecision:'pending',requesterFinalApproval:'pending',recipientFinalApproval:'pending',photoDecision:'pending',createdAt:now,updatedAt:now});return {interest,flow,people};\n}});\nexport const snapshot=internalQuery({args:{},handler:async(ctx)=>{const out={};for(const table of ['registrations','interests','interestFlows','interestFlowEvents','matches','privateDecisionNotes','femaleWorkflowDeliveries','matchmakerNotifications'])out[table]=await ctx.db.query(table as any).collect();return out;}});\n";
async function extra({mut,query,publicClient,snapshot}) {
 const run=await import('./scenarios.mjs');
 report.scenarios=await run.exercise({mut,query,publicClient,snapshot,assert,makeFunctionReference});
}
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
  await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource + await fs.readFile(path.join(root,'ops/decision-runtime-test/fixture.txt'),'utf8'));
  await fs.writeFile(path.join(work,'empty.env'),'');
  report.binarySha256=createHash('sha256').update(await fs.readFile(binary)).digest('hex');
  assert.equal(report.binarySha256,'c20e92b96ec806211410938c58d9321251d784984eb2a9c62e527a322b955d92','pinned official backend binary');
  adminKey=command(binary,['keygen','admin-key','--instance-name',name,'--instance-secret',secret]).trim();
  await start();
  const beforeEnv=await apiFetch('/api/list_environment_variables');
  assert.deepEqual(beforeEnv, {environmentVariables:{}});
  await apiFetch('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:'synthetic-private-notes'}]});
  report.isolation={freshDatabase:true,bind:'127.0.0.1',inheritedEnvironment:Object.keys(env),initialEnvironmentEmpty:true,onlyBackendVariable:'ATTENDANCE_ADMIN_SECRET (synthetic)',beaconDisabled:true,actionFetchProxy:'http://127.0.0.1:1 (deny outbound)',credentials:'fresh random instance secret; synthetic admin/session values only',productionConfigurationRead:false};
  command(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable'],app);
  const client=new ConvexHttpClient(url); client.setAdminAuth(adminKey);
  const mut=(n,a={})=>client.mutation(makeFunctionReference(n),a,{skipQueue:true});
  const query=(n,a={})=>client.query(makeFunctionReference(n),a);
  const snapshot=()=>query('runtimeFixture:snapshot');
  const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});

  const token0='synthetic-runtime-brother',token1='synthetic-runtime-sister';
  const f=await mut('runtimeFixture:seed',{session0:createHash('sha256').update(token0).digest('hex'),session1:createHash('sha256').update(token1).digest('hex')});
  const publicClient=new ConvexHttpClient(url);
  await assert.rejects(publicClient.query(makeFunctionReference('privateDecisionNotes:forSelection'),{interestId:f.interest}));
  const origin='http://127.0.0.1:3754',note='PRIVATE_RUNTIME_7544';
  const body={action:'respond',interestId:f.interest,decision:'decline',decisionNote:note,decisionRequestId:'runtime-request-7544'};
  const action=()=>fetch(origin+'/api/applicant/interests',{method:'POST',headers:{'content-type':'application/json',origin,cookie:'applicant_session='+token1},body:JSON.stringify(body)});
  const {chromium}=await import('@playwright/test');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
   const context=await browser.newContext();await context.addCookies([{name:'applicant_session',value:token1,url:origin}]);
   const page=await context.newPage();
   for(const width of [390,1440]){
    await page.setViewportSize({width,height:1000});await page.goto(origin+'/me?connection='+f.interest+'#applicant-interests');
    await page.getByRole('button',{name:'Decline',exact:true}).click();
    const dialog=page.getByRole('dialog');await dialog.waitFor();
    assert((await dialog.innerText()).includes('Your answer is visible only to our admins, never to the other participant.'));
    assert(await dialog.getByRole('button',{name:'Continue with reason',exact:true}).isDisabled());
    await dialog.getByLabel('Reason (required)').fill('   ');assert(await dialog.getByRole('button',{name:'Continue with reason',exact:true}).isDisabled());
    await page.screenshot({path:evidence+'/real-backend-prompt-'+width+'.png',fullPage:true});
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal((await snapshot()).privateDecisionNotes.length,0);
   }
   await page.getByRole('button',{name:'Decline',exact:true}).click();await page.getByLabel('Reason (required)').fill('  '+note+'  ');
   const saved=page.waitForResponse(r=>r.url().endsWith('/api/applicant/interests')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Continue with reason',exact:true}).click();const savedResponse=await saved;assert.equal(savedResponse.status(),200);body.decisionRequestId=savedResponse.request().postDataJSON().decisionRequestId;
   await context.close();
  } finally {await browser.close();}
  for(let attempt=0;attempt<2;attempt++){const r=await action();assert.equal(r.status,200);assert(!JSON.stringify(await r.json()).includes(note));}
  const history=await publicClient.query(makeFunctionReference('privateDecisionNotes:forSelection'),{adminSecret:'synthetic-private-notes',interestId:f.interest});assert.equal(history.length,1);assert.equal(history[0].note,note);
  for(const token of [token0,token1]){const r=await fetch(origin+'/api/applicant/me',{headers:{cookie:'applicant_session='+token}});assert.equal(r.status,200);assert(!(await r.text()).includes(note));}
  const adminToken=createHash('sha256').update('synthetic-adminsynthetic-salt').digest('hex');
  const bridge=async(cookie)=>fetch(origin+'/api/admin/bridge',{method:'POST',headers:{'content-type':'application/json',origin,cookie},body:JSON.stringify({kind:'query',name:'privateDecisionNotes.forSelection',args:{interestId:f.interest}})});
  assert.equal((await bridge('applicant_session='+token1)).status,401);const authorized=await bridge('admin_token='+adminToken);assert.equal(authorized.status,200);assert((await authorized.text()).includes(note));
  const state=await snapshot();assert.equal(state.privateDecisionNotes.length,1);delete state.privateDecisionNotes;assert(!JSON.stringify(state).includes(note));
  report.checks=['Real isolated Convex mutation and Next applicant route atomic private-note insertion','Exact retry yields one record','Both participant HTTP responses omit note','Unauthenticated backend and applicant-cookie admin bridge denied','Authorized admin bridge returns correct note','Generic documents/events/outboxes omit note'];await extra({mut,query,publicClient,snapshot,apiFetch});report.verdict='pass';
} catch(e) {report.verdict='incomplete';report.error=String(e).replaceAll(adminKey||secret,'[redacted]');process.exitCode=1;}
finally {await stop();await fs.rm(work,{recursive:true,force:true});report.cleanup={backendStopped:true,temporaryDatabaseRemoved:true};report.finishedAt=new Date().toISOString();await fs.writeFile(evidence+'/runtime.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
