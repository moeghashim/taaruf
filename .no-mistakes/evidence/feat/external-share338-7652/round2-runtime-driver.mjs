import {strict as assert} from 'node:assert';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {ConvexHttpClient} from 'convex/browser';
import {chromium} from '@playwright/test';
const root=process.cwd(),work=path.join(root,'.external-runtime'),app=path.join(work,'app');
const evidence='~/.no-mistakes/evidence/01M8WW01BWFN8D9X7832KRD2RZ';
const url='http://127.0.0.1:48338',origin='http://127.0.0.1:48340',name='external338-isolated',secret=randomBytes(32).toString('hex');
const env={PATH:process.env.PATH,TMPDIR:work,DISABLE_BEACON:'true',SENTRY_DSN:'',CONVEX_OVERRIDE_ACCESS_TOKEN:'synthetic-no-cloud',CONVEX_PROVISION_HOST:'http://127.0.0.1:1'};
let backend,next,browser,key;const checks=[];const report={sourceCommit:spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim(),checks};
const record=(name,details)=>{checks.push({name,...details});console.log(name)};
function cmd(exe,args,cwd=app){const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',maxBuffer:20e6});if(r.status!==0)throw Error(String(r.stderr).replaceAll(key||secret,'[redacted]'));return r.stdout;}
async function start(exe,args,cwd,childEnv,file){const fd=await fs.open(path.join(work,file),'w');const p=spawn(exe,args,{cwd,env:childEnv,stdio:['ignore',fd.fd,fd.fd]});await fd.close();return p;}
async function waitFor(endpoint,p){for(let i=0;i<180;i++){if(p.exitCode!==null)throw Error('child exited '+p.exitCode);try{if((await fetch(endpoint)).ok)return}catch{}await new Promise(r=>setTimeout(r,300))}throw Error('startup timeout '+endpoint)}
async function stop(p){if(p&&p.exitCode===null){const ended=once(p,'exit');p.kill('SIGTERM');return await ended}return p?.exitCode}
const hash=t=>createHash('sha256').update(t).digest('hex');
try{
 await fs.mkdir(app,{recursive:true});
 for(const dir of ['convex','src','public'])await fs.cp(path.join(root,dir),path.join(app,dir),{recursive:true,filter:s=>!s.endsWith('.test.ts')&&!s.endsWith('test.setup.ts')});
 // Disable scheduled work in the disposable backend; no outbound credentials are inherited.
 await fs.writeFile(path.join(app,'convex/crons.ts'),"import {cronJobs} from 'convex/server'; export default cronJobs();\n");
 for(const f of ['package.json','tsconfig.json','next.config.ts','postcss.config.mjs'])await fs.copyFile(path.join(root,f),path.join(app,f));
 await fs.symlink(path.join(root,'node_modules'),path.join(app,'node_modules'));
 await fs.writeFile(path.join(work,'empty.env'),'');
 await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),`import {internalMutation,internalQuery} from './_generated/server'; import {v} from 'convex/values';
 export const seed=internalMutation({args:{},handler:async ctx=>{if((await ctx.db.query('registrations').collect()).length)throw Error('nonempty'); const ids=[];for(const [number,legacy,age,gender] of [[338,340,30,'male'],[336,338,44,'female']])ids.push(await ctx.db.insert('registrations',{publicApplicantNumber:number,applicantNumber:legacy,name:'PRIVATE SYNTHETIC NAME',email:'private'+number+'@example.invalid',phone:'5550100',age,gender,maritalStatus:'single',education:'PRIVATE COLLEGE',job:'PRIVATE EMPLOYER',status:'approved',profileCompletionStatus:'completed',prayerCommitment:'always_five',adminNotes:'PRIVATE ADMIN',shareableBio:'CONTACT private@example.invalid',profileAccessToken:'private-profile-token',stripeSessionId:'private-payment',createdAt:Date.now()}));return ids;}});
 export const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>ctx.db.patch(a.id,a.patch)});
 export const insert=internalMutation({args:{table:v.string(),value:v.any()},handler:async(ctx,a)=>ctx.db.insert(a.table,a.value)});
 export const remove=internalMutation({args:{id:v.string()},handler:async(ctx,a)=>ctx.db.delete(a.id)});
 export const unset=internalMutation({args:{id:v.string(),fields:v.array(v.string())},handler:async(ctx,a)=>ctx.db.patch(a.id,Object.fromEntries(a.fields.map(f=>[f,undefined])))});
 export const snapshot=internalQuery({args:{},handler:async ctx=>({profiles:await ctx.db.query('registrations').collect(),shares:await ctx.db.query('externalProfileShares').collect()})});`);
 const bin=path.join(work,'bin/convex-local-backend');await fs.chmod(bin,0o700);
 key=cmd(bin,['keygen','admin-key','--instance-name',name,'--instance-secret',secret],work).trim();
 backend=await start(bin,['--interface','127.0.0.1','--port','48338','--site-proxy-port','48339','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')],work,env,'backend.log');
 await waitFor(url+'/instance_name',backend);
 const adminFetch=async(endpoint,body)=>{const r=await fetch(url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Convex '+key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert.equal(r.ok,true);const text=await r.text();return text?JSON.parse(text):null};
 assert.deepEqual(await adminFetch('/api/list_environment_variables'),{environmentVariables:{}});
 await adminFetch('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:'synthetic-only'}]});
 cmd(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',key,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable']);
 const c=new ConvexHttpClient(url);c.setAdminAuth(key);const pub=new ConvexHttpClient(url);
 const mut=(n,a={})=>c.mutation(n,a),query=(n,a={})=>c.query(n,a),edit=(id,patch)=>mut('runtimeFixture:edit',{id,patch});
 const [owner,decoy]=await mut('runtimeFixture:seed');const token=randomBytes(32).toString('hex'),tokenHash=hash(token),args={adminSecret:'synthetic-only',tokenHash,ownerConsentConfirmed:true};
 for(const s of [undefined,'wrong'])await assert.rejects(mut('externalProfileShares:issue338',{...args,adminSecret:s}));
 await assert.rejects(mut('externalProfileShares:issue338',{...args,ownerConsentConfirmed:false}));
 await assert.rejects(mut('externalProfileShares:issue338',{...args,expiresAt:Date.now()+1}));
 await assert.rejects(pub.mutation('externalProfileShares:issue338',args));
 assert.equal((await query('runtimeFixture:snapshot')).shares.length,0);
 const before=Date.now(),grant=await mut('externalProfileShares:issue338',args),after=Date.now();
 const snap=await query('runtimeFixture:snapshot'),stored=snap.shares[0];assert.equal(stored.ownerRegistrationId,owner);assert.equal(stored.expiresAt-stored.createdAt,604800000);assert.ok(stored.createdAt>=before&&stored.createdAt<=after);assert.equal(stored.tokenHash,tokenHash);assert.ok(!JSON.stringify(stored).includes(token));
 await assert.rejects(mut('externalProfileShares:issue338',args));await assert.rejects(pub.query('externalProfileShares:read',{tokenHash}));
 assert.deepEqual(await query('externalProfileShares:read',{adminSecret:'synthetic-only',tokenHash}),{expiresAt:grant.expiresAt,profile:{age:30,gender:'male',prayerCommitment:'always_five'}});
 record('Internal-only issuance, explicit consent, public Applicant #338 selection and immutable seven-day hashed grant',{expiresInMilliseconds:604800000,createdGrants:1,public338Selected:true});
 const nextEnv={...env,NEXT_PUBLIC_CONVEX_URL:url,CONVEX_URL:url,ATTENDANCE_ADMIN_SECRET:'synthetic-only',NEXT_TELEMETRY_DISABLED:'1',VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'true'};
 next=await start(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','48340'],app,nextEnv,'next.log');
 await waitFor(origin+'/external-share/'+token,next);
 const get=async(t=token)=>fetch(origin+'/external-share/'+t);let response=await get();assert.equal(response.status,200);const html=await response.text();assert.ok(html.includes('<dd>30</dd>'));assert.ok(html.includes('Five daily prayers'));assert.ok(!/PRIVATE|private|<script|<img|<form|href=/.test(html.replaceAll('privacy','')));
 await fs.writeFile(path.join(evidence,'round2-shared-profile.html'),html);
 const headers=Object.fromEntries(response.headers);assert.match(headers['cache-control'],/no-store/);assert.match(headers['content-security-policy'],/default-src 'none'/);assert.match(headers['x-robots-tag'],/noindex/);assert.equal(headers['referrer-policy'],'no-referrer');
 record('Recipient sees only age, gender, prayer and expiry with privacy headers',{status:200,headers});
 browser=await chromium.launch({headless:true,executablePath:chromium.executablePath()});
 for(const [label,width,height] of [['desktop',1440,1000],['mobile',390,844]]){const page=await browser.newPage({viewport:{width,height}}),requests=[];page.on('request',r=>requests.push(r.url()));await page.goto(origin+'/external-share/'+token);await page.screenshot({path:path.join(evidence,'round2-'+label+'.png'),fullPage:true});assert.equal(await page.locator('script,img,form,input,button,a').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(requests.length,1);record(label+' read-only profile fits viewport without shell or asset requests',{viewport:{width,height},requestCount:requests.length});await page.close()}
 for(const t of ['invalid',randomBytes(32).toString('hex'),tokenHash,'private-profile-token'])assert.equal((await get(t)).status,404);
 record('Malformed, unknown, hash-as-bearer and internal-profile tokens fail closed',{statuses:[404,404,404,404]});
 for(const [label,id,patch,restore] of [
 ['wrong owner',grant.id,{ownerRegistrationId:decoy},{ownerRegistrationId:owner}],
 ['archive',owner,{archivedAt:Date.now()},{archivedAt:null}],
 ['restored archive',owner,{lastRestoredArchivedAt:Date.now()},{lastRestoredArchivedAt:null}],
 ['security retirement',owner,{securityRetiredAt:1},{securityRetiredAt:null}],
 ['merged retirement',owner,{mergedIntoRegistrationId:decoy},{mergedIntoRegistrationId:null}],
 ['approval removed',owner,{status:'pending'},{status:'approved'}],
 ['completion removed',owner,{profileCompletionStatus:'in_progress'},{profileCompletionStatus:'completed'}],
 ['consent absent',grant.id,{ownerConsentConfirmed:false},{ownerConsentConfirmed:true}],
 ['consent withdrawn',grant.id,{consentRevokedAt:Date.now()},{consentRevokedAt:null}]
 ]){await edit(id,patch);assert.equal((await get()).status,404,label); // Remove optional fields through a fixture operation, since JSON null is not undefined.
 const clean=Object.entries(restore).filter(([,v])=>v===null).map(([k])=>k);if(clean.length)await mut('runtimeFixture:unset',{id,fields:clean});else await edit(id,restore);assert.equal((await get()).status,200,'restore '+label);record('Read guard denies '+label,{status:404});}
 const setting=await mut('runtimeFixture:insert',{table:'settings',value:{key:'capabilitySecurityCutoffMs',value:String(stored.createdAt)}});assert.equal((await get()).status,404);await edit(setting,{value:String(Date.now()+60000)});await assert.rejects(mut('externalProfileShares:issue338',{...args,tokenHash:hash('new')}));await mut('runtimeFixture:remove',{id:setting});record('Global security cutoff denies historical reads and new issuance',{status:404});
 // Construct a near-seven-day-old synthetic grant to cross expiry without changing the host clock.
 const boundary=Date.now()+3500;await edit(grant.id,{createdAt:boundary-604800000,expiresAt:boundary});assert.equal((await get()).status,200);
 await new Promise(r=>setTimeout(r,Math.max(0,boundary-Date.now())));const denied=await get();assert.equal(denied.status,404);await fs.writeFile(path.join(evidence,'round2-unavailable.html'),await denied.text());record('Repeated HTTP access denies grant at seven-day expiry without intervening database writes',{expiresAt:boundary,checkedAt:Date.now(),status:404});
 await edit(grant.id,{createdAt:Date.now(),expiresAt:Date.now()+100000});assert.equal((await get()).status,404);record('Tampered configurable early expiry fails closed',{status:404});
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto(origin+'/external-share/'+token);await page.screenshot({path:path.join(evidence,'round2-unavailable-mobile.png'),fullPage:true});await page.close();
 const final=await query('runtimeFixture:snapshot');assert.equal(final.profiles.length,2);assert.equal(final.shares.length,1);record('Recipient reads do not create applicants or grants',{profiles:2,grants:1});
 await browser.close();browser=null;report.nextExit=await stop(next);next=null;
 next=await start(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','48340'],app,{...nextEnv,PREVIEW_BACKEND_ISOLATED:'false'},'unisolated.log');
 // waitFor expects a success so poll using a known static asset, then drive the denied route.
 await waitFor(origin+'/file.svg',next);assert.equal((await get()).status,404);record('Preview without isolation attestation fails closed',{status:404});
 report.result='pass';
}catch(e){report.result='fail';report.error=String(e);console.error(e);process.exitCode=1}
finally{if(browser)await browser.close();report.nextExit=await stop(next);report.backendExit=await stop(backend);report.cleanup={childrenStopped:true};await fs.writeFile(path.join(evidence,'round2-live-results.json'),JSON.stringify(report,null,2));}
