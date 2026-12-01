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
const work = await fs.mkdtemp(path.join(root, '.withdrawal-runtime7165-'));
const version = 'precompiled-2026-11-21-cf39368';
const binary = path.join(work, 'bin/convex-local-backend');
const app = path.join(work, 'app');
const url = 'http://127.0.0.1:47477';
const name = `blocked7477-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node ops/blocked7477-runtime.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: 'Omar7477/7487: all open blocked interests grouped independent of stage/direction, terminal history excluded; authorized read-only projection', checks: [] };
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
  server = spawn(binary, ['--interface','127.0.0.1','--port','47477','--site-proxy-port','47478','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')], {cwd:work, env, stdio:['ignore',log.fd,log.fd]});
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
const fixtureSource = `import { internalMutation, internalQuery } from './_generated/server';
import {v} from 'convex/values';
export const seed=internalMutation({args:{female:v.boolean(),status:v.string(),missing:v.boolean(),participant:v.string()},handler:async(ctx,a)=>{
 const event=await ctx.db.insert('events',{title:'Synthetic',eventCode:'synthetic',eventMonth:'2026-11',series:'1plus1_match',location:'Test',startsAt:1,endsAt:2,status:'completed',maleCapacity:10,femaleCapacity:10,createdAt:1,updatedAt:1});
 const people=[];
 for(const [i,gender] of ['male','female',a.participant==='brother'?'female':'male'].entries())people.push(await ctx.db.insert('registrations',{name:'Synthetic '+i,publicApplicantNumber:215+i,gender,age:30,maritalStatus:'single',education:'College',job:'Test',email:i+'@example.invalid',phone:'5550100',status:'approved',createdAt:1}));
 const [brother,sister,third]=people; const fromRegistrationId=a.female?sister:brother,toRegistrationId=a.female?brother:sister;
 const interest=await ctx.db.insert('interests',{fromRegistrationId,toRegistrationId,eventId:event,source:'platform_submission',status:a.status,visibility:'admin_actionable',createdAt:2,updatedAt:2});
 let flow=null;
 if(!a.missing)flow=await ctx.db.insert('interestFlows',{interestId:interest,fromRegistrationId,toRegistrationId,flowStatus:'bio_review',recipientDecision:'accepted',requesterFinalApproval:'pending',recipientFinalApproval:'pending',photoDecision:'pending',createdAt:2,updatedAt:2});
 const other=await ctx.db.insert('matches',{maleRegistrationId:a.participant==='brother'?brother:third,femaleRegistrationId:a.participant==='sister'?sister:third,interestType:'mutual_interest',initiatedBy:'interest_signal',status:'reviewing',createdAt:1,updatedAt:1});
 return {event,brother,sister,interest,flow,other};
}});
export const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>ctx.db.patch(a.id as any,a.patch)});
export const link=internalMutation({args:{interest:v.id('interests'),brother:v.id('registrations'),sister:v.id('registrations'),status:v.string()},handler:async(ctx,a)=>{
 const id=await ctx.db.insert('matches',{maleRegistrationId:a.brother,femaleRegistrationId:a.sister,interestId:a.interest,interestType:'mutual_interest',initiatedBy:'interest_signal',status:a.status,contactGate:'pending_admin_approval',createdAt:10,updatedAt:10});await ctx.db.patch(a.interest,{matchId:id});return id;
}});
export const snapshot=internalQuery({args:{},handler:async(ctx)=>{const state={};for(const table of ['registrations','interests','interestFlows','interestFlowEvents','matches','femaleWorkflowDeliveries','scheduledEmails'])state[table]=await ctx.db.query(table as any).collect();return state;}});
`;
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
  const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
  const observations=[]; report.observations=observations;
  const setup=(a={})=>mut('runtimeFixture:seed',{female:false,status:'new',missing:false,participant:'brother',...a});
  const review=async f=>(await query('interests:getAll',{adminSecret:'withdrawal-test-only'})).find(r=>r._id===f.interest).workbenchReview;
  for(const female of [false,true])for(const status of ['new','queued','active','deferred'])for(const participant of ['brother','sister'])for(const missing of [false,true]){
    const f=await setup({female,status,participant,missing});const before=await snapshot();const blocked=await review(f);
    assert.equal(blocked.blockedByActiveMatch,true);assert.match(blocked.stageLabel??blocked.label,missing?/Linked flow missing/:/Waiting on both/);
    const page=await query('interests:workbenchPage',{adminSecret:'withdrawal-test-only',paginationOpts:{numItems:100,cursor:null}});assert.deepEqual(page.page.find(r=>r._id===f.interest).workbenchReview,blocked);
    assert.deepEqual(await snapshot(),before);
    await edit(f.other,{status:'closed'});const available=await review(f);assert.equal(available.blockedByActiveMatch,false);
    assert.equal((await snapshot()).interests.find(i=>i._id===f.interest).status,status);
    observations.push({scenario:'open-stage-direction-missing-flow',female,status,participant,missing,blocked,afterBlockerClosed:available});
  }
  report.checks.push('32 actual-runtime combinations: both initiation directions, all four open stages, either participant blocked, linked-flow present/missing; getAll/workbenchPage agree; stored state unchanged; closing blocker clears projection');
  for(const status of ['closed','declined','withdrawn']){const f=await setup({status});const r=await review(f);assert.equal(r.blockedByActiveMatch,false);observations.push({scenario:'terminal-interest',status,review:r});}
  for(const status of ['closed','declined','contact_shared']){const f=await setup();await mut('runtimeFixture:link',{interest:f.interest,brother:f.brother,sister:f.sister,status});const r=await review(f);assert.equal(r.blockedByActiveMatch,false);observations.push({scenario:'completed-linked-match',status,review:r});}
  for(const flowStatus of ['closed','declined','contact_shared']){const f=await setup();await edit(f.flow,{flowStatus});const r=await review(f);assert.equal(r.blockedByActiveMatch,false);observations.push({scenario:'terminal-flow',flowStatus,review:r});}
  for(const status of ['closed','declined','paused','reviewing']){const f=await setup();await edit(f.other,{status});const r=await review(f);assert.equal(r.blockedByActiveMatch,status==='reviewing');observations.push({scenario:'authoritative-other-match-status',status,review:r});}
  {const f=await setup();await edit(f.other,{status:'new',interestType:'admin_suggested',initiatedBy:'admin_recommendation'});assert.equal((await review(f)).blockedByActiveMatch,false);await edit(f.other,{matchmakerPresentedAt:10});const presented=await review(f);assert.equal(presented.blockedByActiveMatch,true);observations.push({scenario:'private-draft-versus-presented',presented});}
  report.checks.push('terminal interests/flows/completed linked matches excluded with another active match present; paused and private drafts follow existing availability semantics');
  const publicClient=new ConvexHttpClient(url);
  for(const args of [{},{adminSecret:'wrong'}]){await assert.rejects(()=>publicClient.query(makeFunctionReference('interests:getAll'),args));await assert.rejects(()=>publicClient.query(makeFunctionReference('interests:workbenchPage'),{...args,paginationOpts:{numItems:100,cursor:null}}));}
  const before=await snapshot();await query('interests:getAll',{adminSecret:'withdrawal-test-only'});await query('interests:workbenchPage',{adminSecret:'withdrawal-test-only',paginationOpts:{numItems:100,cursor:null}});assert.deepEqual(await snapshot(),before);
  report.checks.push('real public HTTP client denied missing/wrong admin credentials on both projections; authorized repeated reads leave applicant/workflow/match/outbox state unchanged');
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
  
  await fs.writeFile('~/.no-mistakes/evidence/01M8SX30BGZWYC1S05W9F10WZN/runtime.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
