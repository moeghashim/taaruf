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
const work = await fs.mkdtemp(path.join(root, '.share-disposable-'));
const version = 'precompiled-2026-11-21-cf39368';
const binary = path.join(work, 'bin/convex-local-backend');
const app = path.join(work, 'app');
const url = 'http://127.0.0.1:47880';
const name = `withdrawal7165-${randomUUID()}`;
const secret = randomBytes(32).toString('hex');
const env = { PATH: process.env.PATH, TMPDIR: work, DISABLE_BEACON: 'true', SENTRY_DSN: '', CONVEX_OVERRIDE_ACCESS_TOKEN: 'synthetic-never-authenticate-cloud', CONVEX_PROVISION_HOST: 'http://127.0.0.1:1' };
const report = { command: 'node .share-runtime/run.mjs', startedAt: new Date().toISOString(), sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).stdout.trim(), version, name, url, oracle: 'Author intent: exact-grant consent and per-access media restrictions', checks: [] };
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
  server = spawn(binary, ['--interface','127.0.0.1','--port','47880','--site-proxy-port','47881','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')], {cwd:work, env, stdio:['ignore',log.fd,log.fd]});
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

const fixtureSource=`import {internalMutation,internalQuery} from './_generated/server';
import {v} from 'convex/values';
export const seed=internalMutation({args:{image:v.id("_storage")},handler:async (ctx,{image})=>{
 return await ctx.db.insert('registrations',{publicApplicantNumber:338,name:'Synthetic Person',email:'synthetic@example.invalid',phone:'555',age:30,gender:'female',maritalStatus:'single',education:'College',job:'Engineer & teacher',shareableBio:'Enjoys reading <script>window.injected=true</script>',spouseRequirement1:'Kind',spouseRequirement2:'Patient',spouseRequirement3:'Thoughtful',status:'approved',profileCompletionStatus:'completed',photoSharingPermission:'yes',imageStorageIds:[image],createdAt:Date.now()});
}});
export const upload=internalMutation({args:{},handler:async ctx=>ctx.storage.generateUploadUrl()});
export const edit=internalMutation({args:{id:v.string(),patch:v.any(),clear:v.optional(v.array(v.string()))},handler:async(ctx,a)=>{for(const k of a.clear??[])a.patch[k]=undefined;await ctx.db.patch(a.id,a.patch);}});
export const snapshot=internalQuery({args:{},handler:async ctx=>({owners:await ctx.db.query('registrations').collect(),grants:await ctx.db.query('externalProfileShares').collect()})});`;
let frontend,browser;
const evidence=path.join('~/.no-mistakes/evidence/01M8YXRJ3BBMCHXCTNPPJMF2FC');
await fs.mkdir(evidence,{recursive:true});
try {
 await fs.mkdir(path.join(work,'bin'));
 command('curl',['--fail','--location','--max-time','60','--silent','--show-error',`https://github.com/get-convex/convex-backend/releases/download/${version}/convex-local-backend-aarch64-apple-darwin.zip`,'-o',path.join(work,'backend.zip')]);
 command('unzip',['-q',path.join(work,'backend.zip'),'-d',path.join(work,'bin')]);
 await fs.chmod(binary,0o700);
 await fs.mkdir(app);
 await fs.cp(path.join(root,'convex'),path.join(app,'convex'),{recursive:true,filter:s=>!s.endsWith('.test.ts')&&!s.endsWith('test.setup.ts')&&!s.endsWith('crons.ts')});
 await fs.cp(path.join(root,'src/lib'),path.join(app,'src/lib'),{recursive:true});
 await fs.copyFile(path.join(root,'package.json'),path.join(app,'package.json'));
 await fs.symlink(path.join(root,'node_modules'),path.join(app,'node_modules'));
 await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixtureSource);
 await fs.writeFile(path.join(work,'empty.env'),'');
 adminKey=command(binary,['keygen','admin-key','--instance-name',name,'--instance-secret',secret]).trim();
 await start();
 assert.deepEqual(await apiFetch('/api/list_environment_variables'),{environmentVariables:{}});
 await apiFetch('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:'synthetic-share-only'}]});
 command(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable'],app);
 const client=new ConvexHttpClient(url);client.setAdminAuth(adminKey);
 const mut=(n,a={})=>client.mutation(makeFunctionReference(n),a);
 const snap=()=>client.query(makeFunctionReference('runtimeFixture:snapshot'),{});
 const edit=(id,patch,clear=[])=>mut('runtimeFixture:edit',{id,patch,clear});
 const upload=await mut('runtimeFixture:upload');
 const uploaded=await fetch(upload,{method:'POST',headers:{'Content-Type':'image/png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
 const {storageId}=await uploaded.json();
 const owner=await mut('runtimeFixture:seed',{image:storageId});
 const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex');
 const auth={adminSecret:'synthetic-share-only',tokenHash:hash};
 const grant=await mut('externalProfileShares:issue338',{...auth,ownerConsentConfirmed:true});
 const consent={...auth,grantId:grant.id,expectedExpiresAt:grant.expiresAt,reporter:'Layla',statement:'reports applicant consent',messageId:'7897',inReplyTo:'7895',reportedAt:'2026-12-03T21:39:00Z'};
 const read=(imageIndex)=>mut('externalProfileShares:read',{...auth,...(imageIndex===undefined?{}:{imageIndex})});
 const check=(label)=>{report.checks.push(label);console.log(label);};
 assert.equal(await read(0),null);
 const before=await snap();
 for(const patch of [{adminSecret:'wrong'},{tokenHash:'a'.repeat(64)},{expectedExpiresAt:grant.expiresAt+1}])await assert.rejects(()=>mut('externalProfileShares:record338PhotoConsent',{...consent,...patch}));
 assert.deepEqual(await snap(),before);
 assert.deepEqual(await mut('externalProfileShares:record338PhotoConsent',consent),{recorded:true});
 const after=await snap();
 assert.deepEqual(await mut('externalProfileShares:record338PhotoConsent',consent),{recorded:false});
 assert.deepEqual(await snap(),after);assert.deepEqual(after.owners,before.owners);
 assert.equal(after.grants.length,1);assert.equal(after.grants[0].expiresAt,grant.expiresAt);
 assert.deepEqual(after.grants[0].externalPhotoConsent,{reporter:'Layla',statement:'reports applicant consent',messageId:'7897',inReplyTo:'7895',reportedAt:'2026-12-03T21:39:00Z',recordedAt:after.grants[0].externalPhotoConsent.recordedAt,actor:'authenticated_shared_admin'});
 check('Real local Convex: exact-grant consent rejects wrong auth/hash/expiry; retries preserve audit, owner, grant count and expiry');
 const log=await fs.open(path.join(work,'next.log'),'a');
 frontend=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--port','47882','--hostname','127.0.0.1'],{cwd:root,env:{...env,NEXT_TELEMETRY_DISABLED:'1',CONVEX_URL:url,NEXT_PUBLIC_CONVEX_URL:url,ATTENDANCE_ADMIN_SECRET:'synthetic-share-only',VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'true'},stdio:['ignore',log.fd,log.fd]});await log.close();
 const pageUrl='http://127.0.0.1:47882/external-share/'+token;
 let ready=false;for(let i=0;i<120;i++){try{const r=await fetch(pageUrl);if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert.ok(ready,'frontend startup');
 const html=await fetch(pageUrl);const text=await html.text();
 for(const value of ['Synthetic Person','Engineer &amp; teacher','Kind','Patient','Thoughtful','&lt;script&gt;'])assert.ok(text.includes(value));
 assert.ok(!text.includes('/api/storage/'));assert.ok(!text.includes('<script>'));assert.ok(!text.includes('synthetic@example.invalid'));
 for(const r of [html,await fetch(pageUrl+'/media/0')]){assert.equal(r.status,200);assert.ok(r.headers.get('cache-control').includes('no-store'));assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.equal(r.headers.get('location'),null);}
 const {chromium}=await import('playwright');browser=await chromium.launch({channel:'chrome',headless:true});
 for(const [label,width,height]of [['desktop',1440,1000],['mobile',390,844]]){
 const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});const page=await context.newPage();
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.goto(pageUrl);await page.locator('img').waitFor();assert.equal(await page.locator('img').evaluate(i=>i.complete&&i.naturalWidth>0),true);
 assert.equal(await page.evaluate(()=>!!window.injected),false);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:path.join(evidence,'share-'+label+'.png'),fullPage:true});await context.close();}
 check('Real Next + Convex, desktop/mobile: correct synthetic text and raster photo, escaped script, no overflow/storage URLs/contacts; no-store and no-referrer');
 for(const index of ['-1','1','0.5','99999'])assert.equal((await fetch(pageUrl+'/media/'+index)).status,404);
 assert.equal((await fetch('http://127.0.0.1:47882/external-share/invalid')).status,404);
 for(const patch of [{photoSharingPermission:'no'},{photoSharingPermission:'ask_me_first'},{archivedAt:1},{securityRetiredAt:1},{status:'pending'},{profileCompletionStatus:'in_progress'},{lastRestoredArchivedAt:Date.now()}]){
 await edit(owner,patch);assert.equal((await fetch(pageUrl+'/media/0')).status,404);
 await edit(owner,{photoSharingPermission:'yes',status:'approved',profileCompletionStatus:'completed'},['archivedAt','securityRetiredAt','lastRestoredArchivedAt']);}
 for(const patch of [{consentRevokedAt:1},{externalPhotoConsentRevokedAt:1},{ownerConsentConfirmed:false}]){
 await edit(grant.id,patch);assert.equal((await fetch(pageUrl+'/media/0')).status,404);await assert.rejects(()=>mut('externalProfileShares:record338PhotoConsent',consent));
 await edit(grant.id,{ownerConsentConfirmed:true},['consentRevokedAt','externalPhotoConsentRevokedAt']);}
 await edit(owner,{shareableBio:'mail@example.invalid',job:'https://example.invalid',spouseRequirement1:'+1 (555) 010-1234'});
 const redacted=await(await fetch(pageUrl)).text();for(const value of ['mail@example.invalid','https://example.invalid','555'])assert.ok(!redacted.includes(value));
 check('Live requests deny malformed bearer/index and every owner/consent restriction; contact-like text withheld');
 const expiry=Date.now()+2500;await edit(grant.id,{expiresAt:expiry,createdAt:expiry-604800000});
 assert.equal((await fetch(pageUrl+'/media/0')).status,200);
 await new Promise(r=>setTimeout(r,2700));assert.equal((await fetch(pageUrl)).status,404);assert.equal((await fetch(pageUrl+'/media/0')).status,404);
 check('Local synthetic expiry crossing: previously valid HTML and media become unavailable without cached authorization');
 report.passed=true;
} catch(e){report.passed=false;report.error=String(e).replaceAll(adminKey||secret,'[redacted]');console.error(report.error);process.exitCode=1;}
finally{
 if(browser)await browser.close();
 if(frontend&&frontend.exitCode===null){const exit=once(frontend,'exit');frontend.kill('SIGTERM');report.frontendExit=await exit;}
 await stop();await fs.writeFile(path.join(evidence,'share-runtime.json'),JSON.stringify(report,null,2));
 await fs.rm(work,{recursive:true,force:true});
}
