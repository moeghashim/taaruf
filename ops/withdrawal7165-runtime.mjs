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
const url = 'http://127.0.0.1:47165';
const name = `withdrawal7165-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node ops/withdrawal7165-runtime.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: 'task7165: three new successes per applicant/event, retries unchanged, failures atomic, historical ignored', checks: [] };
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
const fixtureSource = `import { internalMutation, internalQuery } from './_generated/server';
import { v } from 'convex/values';
export const seed = internalMutation({args:{gender:v.string(), prefix:v.string()}, handler:async(ctx,{gender,prefix})=>{
 for(const previous of await ctx.db.query('events').collect()) if(previous.interestSubmissionsEnabled) await ctx.db.patch(previous._id,{interestSubmissionsEnabled:false});
 const now=Date.now();
 const eventFields={title:'Synthetic withdrawal event',eventCode:prefix,eventMonth:'2026-11',series:'1plus1_match',location:'Test',startsAt:now-2000,endsAt:now-1000,status:'completed',maleCapacity:60,femaleCapacity:60,createdAt:now,updatedAt:now};
 const event=await ctx.db.insert('events',{...eventFields,interestSubmissionsEnabled:true});
 const otherEvent=await ctx.db.insert('events',{...eventFields,eventCode:prefix+'other'});
 const people=[]; const sessions=[];
 for(let i=0;i<10;i++){
  const g=i<2?gender:gender==='male'?'female':'male';
  const id=await ctx.db.insert('registrations',{name:'Synthetic Person '+i,publicApplicantNumber:100000+now+i,gender:g,age:30,maritalStatus:'single',education:'College',job:'Engineer',email:prefix+i+'@withdrawal.example.test',phone:'555',status:'approved',searchStatus:'active',paymentStatus:'paid',profileCompletionStatus:'completed',createdAt:now});
  people.push(id); sessions.push(prefix+'session'+i);
  await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:sessions[i],expiresAt:now+86400000,createdAt:now});
  for(const eventId of [event,otherEvent]) await ctx.db.insert('eventRegistrations',{eventId,registrationId:id,gender:g,registrationStatus:'approved',confirmationStatus:'confirmed',attendanceStatus:'attended',eligibilityStatus:'approved_member',createdAt:now,updatedAt:now});
 }
 return {event,otherEvent,people,sessions};
}});
export const edit = internalMutation({args:{id:v.string(),patch:v.optional(v.any()),remove:v.optional(v.boolean())},handler:async(ctx,a)=>{if(a.remove) await ctx.db.delete(a.id);else await ctx.db.patch(a.id,a.patch);}});
export const snapshot = internalQuery({args:{},handler:async(ctx)=>{
 const result={}; for(const table of ['registrations','applicantSessions','events','eventRegistrations','interests','eventInterestWithdrawals','interestFlows','interestFlowEvents','femaleWorkflowOutbox']) result[table]=await ctx.db.query(table).collect(); return result;
}});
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
  assert.equal((await snapshot()).registrations.length,0);
  report.checks.push('fresh deployed schema contains zero applicants before seeding');
  const edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
  const setup=async(gender)=>{
    const f=await mut('runtimeFixture:seed',{gender,prefix:randomUUID()});
    f.submit=async(target=2,owner=0,event=f.event)=> {
      // Public submission resolves the permanent applicant number from persisted fixtures.
      const s=await snapshot(); const person=s.registrations.find(p=>p._id===f.people[target]);
      return mut('applicantInterests:submitInterestNumber',{sessionHash:f.sessions[owner],expectedEventId:event,applicantNumber:person.publicApplicantNumber,applicantName:'Synthetic',photoConsent:'no'});
    };
    f.withdraw=(interestId,owner=0)=>mut('applicantInterests:withdrawOutbound',{sessionHash:f.sessions[owner],interestId});
    f.dashboard=(owner=0)=>query('applicantInterests:getDashboard',{sessionHash:f.sessions[owner]});
    f.count=async(count,owner=0,event=f.event)=>{
      const s=await snapshot(); const rows=s.eventInterestWithdrawals.filter(r=>r.registrationId===f.people[owner]&&r.eventId===event);
      assert.equal(rows.length,count===0?0:1); if(count) assert.equal(rows[0].count,count);
      if(event===f.event){ const d=await f.dashboard(owner); assert.equal(d.eventWithdrawalCount,count); assert.equal(d.eventWithdrawalsRemaining,3-count); }
    };
    return f;
  };
  async function unchangedFailure(fn,pattern) {const before=await snapshot();await assert.rejects(fn,pattern);assert.deepEqual(await snapshot(),before);}
  for(const gender of ['male','female']){
    let f=await setup(gender); await f.count(0);
    for(let n=1;n<=3;n++){
      const {interestId}=await f.submit(n+1); assert.equal((await f.dashboard()).interestSubmissions.length,1);
      await f.withdraw(interestId); await f.count(n); assert.equal((await f.dashboard()).interestSubmissions.length,0);
      const s=await snapshot(); const row=s.interests.find(r=>r._id===interestId); assert.equal(row.status,'withdrawn');assert.equal(typeof row.slotReturnedAt,'number');
      const flow=s.interestFlows.find(r=>r.interestId===interestId);assert.equal(flow.flowStatus,'closed');assert.equal(flow.closedReason,'requester_withdrew');
      await f.withdraw(interestId); assert.deepEqual(await snapshot(),s);
    }
    const fourth=await f.submit(5); await unchangedFailure(()=>f.withdraw(fourth.interestId),/3 withdrawals/);
    const fourthFlow=(await snapshot()).interestFlows.find(r=>r.interestId===fourth.interestId);
    await mut('runtimeFixture:edit',{id:fourthFlow._id,remove:true});
    await unchangedFailure(()=>f.withdraw(fourth.interestId),/3 withdrawals/);
    report.checks.push(gender+': rejected fourth also rolls back flow creation performed before quota check');
    report.checks.push(gender+': 0..3 persisted successes, one charged-slot return each, unchanged retries, atomic fourth rejection');
    f=await setup(gender);
    const a=await f.submit(2),b=await f.submit(3);
    await Promise.all([f.withdraw(a.interestId),f.withdraw(b.interestId)]);await f.count(2);
    const c=await f.submit(4),d=await f.submit(5);
    const race=await Promise.allSettled([f.withdraw(c.interestId),f.withdraw(d.interestId)]);
    assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.match(race.find(r=>r.status==='rejected').reason.message,/3 withdrawals/);await f.count(3);
    const state=await snapshot(); const rows=state.interests.filter(r=>[c.interestId,d.interestId].includes(r._id));assert.equal(rows.filter(r=>r.status==='withdrawn').length,1);assert.equal(rows.filter(r=>r.slotReturnedAt!==undefined).length,1);assert.equal((await f.dashboard()).interestSubmissions.length,1);
    assert.equal(state.interestFlowEvents.filter(r=>r.eventType==='outbound_withdrawn'&&[a.interestId,b.interestId,c.interestId,d.interestId].includes(r.interestId)).length,3);
    report.checks.push(gender+': distinct first-ledger insert race and near-cap OCC race preserve exactly one ledger, flow audit, charge and withdrawal outcomes');
    f=await setup(gender);const dup=await f.submit();await Promise.all([f.withdraw(dup.interestId),f.withdraw(dup.interestId),f.withdraw(dup.interestId)]);await f.count(1);assert.equal((await f.dashboard()).interestSubmissions.length,0);
    report.checks.push(gender+': three concurrent identical requests consume and refund once');
    f=await setup(gender);
    for(let n=0;n<3;n++){const i=await f.submit();await f.withdraw(i.interestId);await mut('runtimeFixture:edit',{id:i.interestId,remove:true});}
    const recreated=await f.submit();await unchangedFailure(()=>f.withdraw(recreated.interestId),/3 withdrawals/);await f.count(3);await f.count(0,1);
    const other=await f.submit(3,1);await f.withdraw(other.interestId,1);await f.count(1,1);await f.count(3);
    await edit(f.event,{interestSubmissionsEnabled:false});await edit(f.otherEvent,{interestSubmissionsEnabled:true});
    const nextEvent=await f.submit(4,0,f.otherEvent);await f.withdraw(nextEvent.interestId);await f.count(1,0,f.otherEvent);
    report.checks.push(gender+': deletion/recreation cannot reset count; applicant and event ledgers isolated');
    f=await setup(gender);const legacy=await f.submit();await edit(legacy.interestId,{status:'withdrawn',slotReturnedAt:100});const historical=await snapshot();await f.count(0);await f.withdraw(legacy.interestId);assert.deepEqual(await snapshot(),historical);const fresh=await f.submit(3);await f.withdraw(fresh.interestId);await f.count(1);
    report.checks.push(gender+': historical withdrawals ignored on reads and retries');
    for(const source of ['admin_entered','email','whatsapp']){
      f=await setup(gender);const charged=await f.submit();
      for(let n=1;n<=4;n++){
        const id=await mut('interests:create',{adminSecret:'withdrawal-test-only',fromRegistrationId:f.people[0],toRegistrationId:f.people[n+2],eventId:f.event,source});
        if(n===4)await unchangedFailure(()=>f.withdraw(id),/3 withdrawals/);
        else{await f.withdraw(id);await f.count(n);const s=await snapshot();assert.equal(s.interests.find(r=>r._id===id).slotReturnedAt,undefined);await f.withdraw(id);assert.deepEqual(await snapshot(),s);}
        assert.deepEqual((await f.dashboard()).interestSubmissions.map(r=>r.interestId),[charged.interestId]);
      }
    }
    report.checks.push(gender+': all three manual event origins count, cap at three and never credit platform slots');
    f=await setup(gender);await edit(f.otherEvent,{eventCode:'manual-admin',series:'manual'});
    for(let n=2;n<6;n++){const id=await mut('interests:create',{adminSecret:'withdrawal-test-only',fromRegistrationId:f.people[0],toRegistrationId:f.people[n],eventId:f.otherEvent,source:'admin_entered'});await f.withdraw(id);assert.equal((await snapshot()).interests.find(r=>r._id===id).slotReturnedAt,undefined);}
    await f.count(0,0,f.otherEvent);await f.count(0);
    report.checks.push(gender+': four non-event manual-admin withdrawals remain excluded');
    for(const reason of ['absent','expired','revoked','wrong-owner','archived-owner','archived-recipient','pending','closed','advanced-flow',...(gender==='female'?['advanced-female']:[])]){
      f=await setup(gender);const {interestId}=await f.submit();let sessionHash=f.sessions[0];const s=await snapshot();const session=s.applicantSessions.find(r=>r.sessionHash===sessionHash);
      if(reason==='absent')sessionHash='missing';if(reason==='wrong-owner')sessionHash=f.sessions[1];
      if(reason==='expired')await edit(session._id,{expiresAt:0});if(reason==='revoked')await edit(session._id,{revokedAt:Date.now()});
      if(reason.startsWith('archived'))await edit(f.people[reason==='archived-owner'?0:2],{archivedAt:Date.now()});
      if(reason==='pending')await edit(f.people[0],{status:'pending'});if(reason==='closed')await edit(interestId,{status:'closed'});
      if(reason==='advanced-female')await edit(interestId,{femaleWorkflow:{state:'awaiting_brother_review'}});
      if(reason==='advanced-flow')await edit(s.interestFlows.find(r=>r.interestId===interestId)._id,{flowStatus:'bio_review'});
      await unchangedFailure(()=>mut('applicantInterests:withdrawOutbound',{interestId,sessionHash}));
    }
    report.checks.push(gender+': absent/expired/revoked auth, ownership, archive, approval and invalid stage leave all persisted tables unchanged');
  }
  const f=await setup('male');const kept=await f.submit();await mut('applicantInterests:respondToInbound',{sessionHash:f.sessions[2],interestId:kept.interestId,decision:'keep_open'});await edit(f.event,{interestSubmissionsEnabled:false,status:'cancelled'});assert.equal((await f.dashboard()).outbound.find(r=>r.interestId===kept.interestId).canWithdraw,true);await f.withdraw(kept.interestId);assert.equal((await snapshot()).eventInterestWithdrawals.find(r=>r.registrationId===f.people[0]&&r.eventId===f.event).count,1);assert.equal(typeof (await snapshot()).interests.find(r=>r._id===kept.interestId).slotReturnedAt,'number');
  report.checks.push('Keep Open remains withdrawable after event submissions close/cancel');
  const persisted=await snapshot();report.fixtureRows=Object.fromEntries(Object.entries(persisted).map(([table,rows])=>[table,rows.length]));await stop();await start();assert.deepEqual(await snapshot(),persisted);
  report.checks.push('all persisted observations survive a full backend process restart');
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
  await fs.writeFile(path.join(root,'evidence/withdrawal7165-runtime.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}
