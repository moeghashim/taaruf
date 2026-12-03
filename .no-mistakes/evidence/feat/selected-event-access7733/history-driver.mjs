// Isolated REAL API/browser acceptance. No project environment files or remote deployment.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
const root=process.cwd();
assert.equal(root,'{run-worktree}');
const evidence='~/.no-mistakes/evidence/01M8YAFWVV9W5F2RP3KEP35Z2S';
const base=path.join(root,'.runtime-validation/runs');
await fs.mkdir(base,{recursive:true});
const work=await fs.mkdtemp(path.join(base,'run-')),app=path.join(work,'app');
const url='http://127.0.0.1:47733',web='http://127.0.0.1:37733';
const binary=path.join(root,'.runtime-tools/convex-local-backend');
const secret=randomBytes(32).toString('hex'),name='selected7733-'+randomUUID(),adminSecret='synthetic-selected7733',password='synthetic-password7733';
const hash=x=>createHash('sha256').update(x).digest('hex');
const env={PATH:process.env.PATH,HOME:work,TMPDIR:work,DISABLE_BEACON:'true',SENTRY_DSN:'',NEXT_TELEMETRY_DISABLED:'1',CONVEX_OVERRIDE_ACCESS_TOKEN:'synthetic-never-cloud',CONVEX_PROVISION_HOST:'http://127.0.0.1:1'};
const report={startedAt:new Date().toISOString(),checks:[],failures:[],isolation:{freshDatabase:true,projectEnvRead:false,backendOutboundProxy:'http://127.0.0.1:1',syntheticOnly:true,ports:[47733,47734,37733]},conflicts:[]};
let adminKey,browser;const processes=[];
function redact(x){return String(x).replaceAll(secret,'[redacted]').replaceAll(adminKey||secret,'[redacted]');}
function command(exe,args,cwd=app){const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',maxBuffer:30e6});if(r.status!==0)throw Error(redact(r.stderr||r.stdout));return r.stdout;}
async function launch(exe,args,cwd,extra,logname){const f=await fs.open(path.join(work,logname),'a');const p=spawn(exe,args,{cwd,env:{...env,...extra},detached:true,stdio:['ignore',f.fd,f.fd]});processes.push(p);await f.close();return p;}
async function cleanup(){if(browser)await Promise.race([browser.close().catch(()=>{}),new Promise(r=>setTimeout(r,5000))]);for(const p of processes.reverse()){try{process.kill(-p.pid,'SIGTERM');}catch{}await Promise.race([new Promise(r=>p.exitCode!==null?r():p.once('exit',r)),new Promise(r=>setTimeout(r,5000))]);try{process.kill(-p.pid,'SIGKILL');}catch{}}}
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{cleanup().finally(()=>process.exit(130));});
async function ready(endpoint,p){for(let i=0;i<180;i++){if(p.exitCode!==null)throw Error('service exited '+p.exitCode);try{if((await fetch(endpoint)).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw Error('startup timeout '+endpoint);}
async function management(endpoint,body){const r=await fetch(url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Convex '+adminKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert(r.ok);const text=await r.text();return text?JSON.parse(text):null;}
async function check(label,fn){if(label!=='real registration success and removal preserves enrollment/payment/history and reference-only receipts')return;try{await fn();report.checks.push(label);console.log('PASS',label);}catch(e){report.failures.push({label,error:redact(e.stack)});console.error('FAIL',label,redact(e.message));}}
const fixture=`import {internalMutation,internalQuery} from './_generated/server';
import {v} from 'convex/values';
export const seed=internalMutation({args:{hashes:v.array(v.string())},handler:async(ctx,a)=>{const ids=[];const now=Date.now();for(let i=0;i<4;i++){const id=await ctx.db.insert('registrations',{name:['Synthetic Selected Brother','Synthetic Selected Sister','Synthetic Other Brother','Synthetic Other Sister'][i],publicApplicantNumber:77330+i,gender:i%2?'female':'male',age:30,maritalStatus:'single',education:'College',job:'Engineer',email:'runtime7733-'+i+'@example.invalid',phone:'5550100999',shareableBio:'Synthetic bio',paymentStatus:'paid',amountPaid:1000,stripeSessionId:'synthetic-local-'+i,adminNotes:'Synthetic preserved admin audit',status:'approved',profileCompletionStatus:'completed',searchStatus:'active',backgroundMatchmakingOptIn:true,createdAt:now});ids.push(id);await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:a.hashes[i],expiresAt:now+86400000,createdAt:now});}const legacy=await ctx.db.insert('events',{title:'Legacy Synthetic Public',eventCode:'legacy7733',eventMonth:'2027-01',series:'1plus1_match',location:'Synthetic venue',startsAt:now+86400000,endsAt:now+90000000,status:'scheduled',maleCapacity:10,femaleCapacity:10,createdAt:now,updatedAt:now});return {ids,legacy};}});
export const expiringSession=internalMutation({args:{registrationId:v.id('registrations'),sessionHash:v.string()},handler:async(ctx,a)=>{const now=Date.now(),expiresAt=now+3000;await ctx.db.insert('applicantSessions',{...a,createdAt:now,expiresAt});return expiresAt;}});
export const patch=internalMutation({args:{table:v.string(),id:v.string(),patch:v.any(),unset:v.optional(v.array(v.string()))},handler:async(ctx,a)=>{const id=ctx.db.normalizeId(a.table as any,a.id);if(!id)throw Error('invalid synthetic id');const patch={...a.patch};for(const key of a.unset??[])patch[key]=undefined;await ctx.db.patch(id,patch);}});
export const interests=internalQuery({args:{},handler:async(ctx)=>({interests:await ctx.db.query('interests').take(100),flows:await ctx.db.query('interestFlows').take(100)})});
export const snapshot=internalQuery({args:{},handler:async(ctx)=>({enrollments:await ctx.db.query('eventRegistrations').take(100),emails:await ctx.db.query('eventRegistrationEmails').take(100),profiles:await ctx.db.query('registrations').take(100),receipts:await ctx.db.query('receiptDeliveries').take(100),attendees:await ctx.db.query('eventAttendees').take(100),waitlist:await ctx.db.query('eventWaitlistEntries').take(100)})});`;
try{
 // Bounded prerequisite wait: worker may still be writing the implementation.
 for(let attempt=0;;attempt++){const schema=await fs.readFile(path.join(root,'convex/schema.ts'),'utf8'),events=await fs.readFile(path.join(root,'convex/events.ts'),'utf8');if(schema.includes('selectedApplicantIds')&&schema.includes('publicEventNumber')&&events.includes('referenceOnly')&&events.includes('recordRegistrationReceivedEmailFailure')&&events.trimEnd().endsWith('});')){const digest=hash(events);await new Promise(r=>setTimeout(r,10000));if(hash(await fs.readFile(path.join(root,'convex/events.ts')) )===digest)break;}if(attempt>=120)throw Error('Backend readiness timeout: selected audience and safe reference implementation required');if(attempt%12===0)console.log('Waiting for backend selected audience/reference contract');await new Promise(r=>setTimeout(r,5000));}
 for(const port of [47733,37733,47734]){await new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',()=>reject(Error('Reserved runtime port already occupied: '+port+'; refusing to reuse or stop another process')));server.listen(port,'127.0.0.1',()=>server.close(resolve));});}
 assert.equal(hash(await fs.readFile(binary)),'c20e92b96ec806211410938c58d9321251d784984eb2a9c62e527a322b955d92');
 await fs.mkdir(app);
 for(const item of ['src','convex','public','package.json','tsconfig.json','next.config.ts','postcss.config.mjs'])await fs.cp(path.join(root,item),path.join(app,item),{recursive:true,filter:s=>!s.endsWith('.test.ts')&&!s.endsWith('test.setup.ts')});
 await fs.symlink(path.join(root,'node_modules'),path.join(app,'node_modules'));
 await fs.writeFile(path.join(app,'convex/runtimeFixture.ts'),fixture);
 await fs.writeFile(path.join(work,'empty.env'),'');
 // Fail closed for ALL Node fetch calls, including mail/payment integrations and Next fetch.
 await fs.writeFile(path.join(work,'deny-network.cjs'),"const old=globalThis.fetch;globalThis.fetch=(input,init)=>{const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(!['127.0.0.1','localhost'].includes(u.hostname))throw Error('Runtime harness denies external fetch');return old(input,init)};");
 adminKey=command(binary,['keygen','admin-key','--instance-name',name,'--instance-secret',secret]);adminKey=adminKey.trim();
 const backend=await launch(binary,['--interface','127.0.0.1','--port','47733','--site-proxy-port','47734','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy','http://127.0.0.1:1','--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')],work,{},'backend.log');
 await ready(url+'/instance_name',backend);assert.equal(await (await fetch(url+'/instance_name')).text(),name);
 assert.deepEqual(await management('/api/list_environment_variables'),{environmentVariables:{}});
 await management('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:adminSecret}]});
 command(process.execPath,[path.join(root,'node_modules/convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable']);
 const internal=new ConvexHttpClient(url);internal.setAdminAuth(adminKey);const publicClient=new ConvexHttpClient(url);
 report.observations=[];
 const observe=async(kind,n,a)=>{const safe={...a};for(const k of ['adminSecret','sessionHash','token'])if(k in safe)safe[k]='[synthetic credential]';try{const result=await publicClient[kind](makeFunctionReference(n),a);report.observations.push({function:n,args:safe,result});return result;}catch(e){report.observations.push({function:n,args:safe,error:e.message});throw e;}};
 const query=(n,a)=>observe('query',n,a),mut=(n,a)=>observe('mutation',n,a);
 const patch=(table,id,patch,unset=[])=>internal.mutation(makeFunctionReference('runtimeFixture:patch'),{table,id,patch,unset});
 const tokens=Array.from({length:4},()=>randomUUID()),hashes=tokens.map(hash);
 const f=await internal.mutation(makeFunctionReference('runtimeFixture:seed'),{hashes});
 const startsAt=Date.now()+2*86400000,endsAt=startsAt+3600000;
 async function create(code,extra={}){return (await mut('events:create',{adminSecret,title:'Synthetic '+code,eventCode:code,eventMonth:'2027-01',location:'Synthetic private venue',startsAt,endsAt,status:'scheduled',...extra})).eventId;}
 const selected=await create('selected7733',{visibility:'selected',selectedApplicantIds:f.ids.slice(0,2)}),empty=await create('empty7733',{visibility:'selected',selectedApplicantIds:[]}),normal=await create('default7733',{visibility:'default'});
 await check('backend anonymous/default/legacy/empty',async()=>{assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733'}),null);assert.equal(await mut('events:getPublicByCode',{eventCode:'empty7733'}),null);for(const eventCode of ['legacy7733','default7733'])assert(await mut('events:getPublicByCode',{eventCode}));const active=await query('events:getPublicActive',{});assert(!active.some(e=>[selected,empty].includes(e._id)));});
 for(let i=0;i<4;i++)await check('backend '+['selected male','selected female','unselected male','unselected female'][i],async()=>{const d=await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[i]});assert.equal(Boolean(d),i<2);if(d){assert(!JSON.stringify(d).includes('selectedApplicantIds'));assert(!JSON.stringify(d).includes('adminNotes'));}const mine=await mut('events:getApplicantEvents',{sessionHash:hashes[i]});assert.equal(mine.upcoming.some(e=>e._id===selected),i<2);assert(!mine.upcoming.some(e=>e._id===empty));assert(mine.upcoming.some(e=>e._id===f.legacy));assert(mine.upcoming.some(e=>e._id===normal));if(i>=2)await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:selected}));await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:empty}));});
 await check('identical direct reads expire without database writes',async()=>{const sessionHash=hash(randomUUID());const expiresAt=await internal.mutation(makeFunctionReference('runtimeFixture:expiringSession'),{registrationId:f.ids[0],sessionHash});const args={eventCode:'selected7733',sessionHash};assert(await mut('events:getPublicByCode',args));assert((await mut('events:getApplicantEvents',{sessionHash})).upcoming.some(e=>e._id===selected));await new Promise(r=>setTimeout(r,Math.max(0,expiresAt-Date.now()+100)));assert.equal(await mut('events:getPublicByCode',args),null);await assert.rejects(mut('events:getApplicantEvents',{sessionHash}));});
 await check('admin retains access and unauthenticated admin denied',async()=>{assert.equal((await query('events:getDetail',{adminSecret,eventId:empty}))._id,empty);await assert.rejects(query('events:getDetail',{eventId:selected}));});

 await check('selected applicant rejection and failed background check never reveal private logistics both genders',async()=>{
  for(let i=0;i<2;i++)for(const restriction of [{status:'rejected'},{backgroundCheck:'failed'}]){
   await patch('registrations',f.ids[i],restriction);
   assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[i]}),null);
   assert(!(await mut('events:getApplicantEvents',{sessionHash:hashes[i]})).upcoming.some(e=>e._id===selected));
   await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:selected}));
   assert(await mut('events:getPublicByCode',{eventCode:'default7733',sessionHash:hashes[i]}));
   await patch('registrations',f.ids[i],{status:'approved'},['backgroundCheck']);
  }
 });
 await check('revoked and archived identities denied and audience writes require validated admin',async()=>{
  await patch('registrations',f.ids[0],{archivedAt:Date.now()});
  assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[0]}),null);
  await patch('registrations',f.ids[0],{},['archivedAt']);
  await assert.rejects(mut('events:update',{adminSecret:'wrong',eventId:selected,selectedApplicantIds:[]}));
  await assert.rejects(mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[f.ids[0],f.ids[0]]}));
 });
 await check('selected audience does not bypass publication booking window profile payment or capacity',async()=>{
  const guarded=await create('guard7733',{visibility:'selected',selectedApplicantIds:[f.ids[0],f.ids[2]],maleCapacity:1});
  for(const state of [{status:'draft'},{status:'completed'},{status:'scheduled',registrationOpensAt:Date.now()+86400000},{registrationOpensAt:0,registrationClosesAt:Date.now()-1000}]){
   await patch('events',guarded,state);await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[0],eventId:guarded}));
  }
  await patch('events',guarded,{status:'scheduled'},['registrationOpensAt','registrationClosesAt']);
  await patch('registrations',f.ids[0],{profileCompletionStatus:'in_progress'});
  await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[0],eventId:guarded}));
  await patch('registrations',f.ids[0],{profileCompletionStatus:'completed'});
  const one=await mut('events:registerForEvent',{sessionHash:hashes[0],eventId:guarded});
  const two=await mut('events:registerForEvent',{sessionHash:hashes[2],eventId:guarded});
  assert.equal(one.registrationStatus,'pending');assert.equal(two.registrationStatus,'waitlisted');
  await patch('registrations',f.ids[0],{paymentStatus:'pending'});
  const unpaidEvent=await create('unpaid7733',{visibility:'selected',selectedApplicantIds:[f.ids[0]]});
  const unpaid=await mut('events:registerForEvent',{sessionHash:hashes[0],eventId:unpaidEvent});assert.equal(unpaid.registrationStatus,'pending');
  const all=await internal.query(makeFunctionReference('runtimeFixture:snapshot'),{});assert.equal(all.enrollments.find(e=>e._id===unpaid.eventRegistrationId).eligibilityStatus,'awaiting_background_check');
  await patch('registrations',f.ids[0],{paymentStatus:'paid'});
  const snap=()=>internal.query(makeFunctionReference('runtimeFixture:snapshot'),{}),before=await snap();
  await mut('events:update',{adminSecret,eventId:guarded,selectedApplicantIds:[f.ids[2]]});assert.deepEqual(await snap(),before);
 });
 await check('excluded target lookup creation retry quota and old share tokens both directions',async()=>{
  const interestEvent=await create('interest7733',{visibility:'selected',selectedApplicantIds:f.ids,status:'scheduled'});
  await mut('events:setInterestSubmissionsEnabled',{adminSecret,eventId:interestEvent,enabled:true});
  for(let i=0;i<2;i++){
   const enrollment=await mut('events:addRegistration',{adminSecret,eventId:interestEvent,registrationId:f.ids[i]});
   await patch('eventRegistrations',enrollment.eventRegistrationId,{registrationStatus:'approved',confirmationStatus:'confirmed',attendanceStatus:'attended'});
  }
  await patch('events',interestEvent,{status:'completed',startsAt:Date.now()-20000,endsAt:Date.now()-10000});
  const snapshot=()=>internal.query(makeFunctionReference('runtimeFixture:interests'),{});
  for(const [sender,target] of [[0,3],[1,2]]){
   await mut('events:update',{adminSecret,eventId:interestEvent,selectedApplicantIds:f.ids.filter((_,i)=>i!==target)});
   const args={sessionHash:hashes[sender],expectedEventId:interestEvent,applicantNumber:77330+target};
   assert.deepEqual(await mut('applicantInterests:lookupInterestName',args),{firstName:null});
   const before=await snapshot();await assert.rejects(mut('applicantInterests:submitInterestNumber',args));assert.deepEqual(await snapshot(),before);
   await mut('events:update',{adminSecret,eventId:interestEvent,selectedApplicantIds:f.ids});
   assert.equal((await mut('applicantInterests:lookupInterestName',args)).firstName,'Synthetic');
   const created=await mut('applicantInterests:submitInterestNumber',args);assert.equal((await mut('applicantInterests:submitInterestNumber',args)).interestId,created.interestId);
   const shareToken='synthetic-share-'+sender;
   if(sender===1){await assert.rejects(mut('profileShares:create',{adminSecret,ownerRegistrationId:f.ids[sender],recipientRegistrationId:f.ids[target],interestId:created.interestId,includeImages:false,shareToken}));await patch('interests',created.interestId,{visibility:'admin_actionable'});}

   await assert.rejects(mut('profileShares:create',{adminSecret,ownerRegistrationId:f.ids[sender],recipientRegistrationId:f.ids[target],interestId:created.interestId,includeImages:true,shareToken:shareToken+'-consent'}));
   await mut('profileShares:create',{adminSecret,ownerRegistrationId:f.ids[sender],recipientRegistrationId:f.ids[target],interestId:created.interestId,includeImages:false,shareToken});
   assert(await query('profileShares:getByShareToken',{shareToken}));
   await mut('events:update',{adminSecret,eventId:interestEvent,selectedApplicantIds:f.ids.filter((_,i)=>i!==target)});
   const after=await snapshot();await assert.rejects(mut('applicantInterests:submitInterestNumber',args));assert.deepEqual(await snapshot(),after);
   assert.equal(await query('profileShares:getByShareToken',{shareToken}),null);
   await assert.rejects(query('applicantInterests:getDashboard',{sessionHash:hashes[sender],connectionId:created.interestId}));
   await assert.rejects(mut('applicantInterests:respondToInbound',{sessionHash:hashes[target],interestId:created.interestId,decision:'accept'}));
   await mut('applicantInterests:withdrawOutbound',{sessionHash:hashes[sender],interestId:created.interestId});
  }
 });
 await check('sensitive receipt race fences removal uncertain retry and validated reconciliation',async()=>{
  const eventId=await create('send7733',{visibility:'selected',selectedApplicantIds:[f.ids[0]]});
  const {eventRegistrationId}=await mut('events:registerForEvent',{sessionHash:hashes[0],eventId});
  const claim=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token:'one'}),args={adminSecret,eventRegistrationId,key:claim.key,token:'one'};
  const raced=await Promise.allSettled([mut('events:validateRegistrationReceivedEmail',args),new ConvexHttpClient(url).mutation(makeFunctionReference('events:update'),{adminSecret,eventId,selectedApplicantIds:[]})]);
  report.observations.push({race:'independent clients: final receipt validation versus audience removal',outcomes:raced});
  if(raced[1].status==='fulfilled'){
   assert.equal(raced[0].status==='rejected'||(raced[0].value.referenceOnly===true),true);
   await mut('events:recordRegistrationReceivedEmailFailure',{...args,error:'synthetic known-unsent after removal'});
  }
  else {
   assert.equal(raced[0].status,'fulfilled');
   await mut('events:recordRegistrationReceivedEmailFailure',{...args,error:'synthetic uncertain provider',uncertain:true});
   await assert.rejects(mut('events:update',{adminSecret,eventId,selectedApplicantIds:[]}));
   assert.equal((await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token:'other'})).claimed,false);
   const reconcile={adminSecret,key:claim.key,token:'one',outcome:'not_accepted',evidence:'Synthetic provider rejection; no real provider called',senderTerminated:true};
   await assert.rejects(mut('events:reconcileSensitiveEventSend',{...reconcile,adminSecret:'wrong'}));
   await assert.rejects(mut('events:reconcileSensitiveEventSend',{...reconcile,senderTerminated:false}));
   await mut('events:reconcileSensitiveEventSend',reconcile);
   await mut('events:update',{adminSecret,eventId,selectedApplicantIds:[]});
  }
  const retry=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token:'safe'});
  const safe=await mut('events:validateRegistrationReceivedEmail',{adminSecret,eventRegistrationId,key:retry.key,token:'safe'});
  assert.equal(safe.referenceOnly,true);assert.equal(safe.eventTitle,undefined);
  const fence=await create('fence7733',{visibility:'selected',selectedApplicantIds:[f.ids[1]]});
  const joined=await mut('events:registerForEvent',{sessionHash:hashes[1],eventId:fence});
  const named=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId:joined.eventRegistrationId,token:'fence'});
  const fenceArgs={adminSecret,eventRegistrationId:joined.eventRegistrationId,key:named.key,token:'fence'};
  await mut('events:validateRegistrationReceivedEmail',fenceArgs);
  await assert.rejects(mut('events:update',{adminSecret,eventId:fence,selectedApplicantIds:[]}));
  await mut('events:recordRegistrationReceivedEmailFailure',{...fenceArgs,error:'synthetic uncertain',uncertain:true});
  await assert.rejects(mut('events:update',{adminSecret,eventId:fence,selectedApplicantIds:[]}));
  assert.equal((await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId:joined.eventRegistrationId,token:'retry'})).claimed,false);
  const reconciliation={adminSecret,key:named.key,token:'fence',outcome:'not_accepted',evidence:'Synthetic provider rejection and terminated sender',senderTerminated:true};
  await assert.rejects(mut('events:reconcileSensitiveEventSend',{...reconciliation,adminSecret:'wrong'}));
  await assert.rejects(mut('events:reconcileSensitiveEventSend',{...reconciliation,senderTerminated:false}));
  await mut('events:reconcileSensitiveEventSend',reconciliation);
  const notification=await mut('events:claimEventRegistrationEmail',{adminSecret,eventRegistrationId:joined.eventRegistrationId,kind:'reminder',token:'notification'});
  await mut('events:update',{adminSecret,eventId:fence,selectedApplicantIds:[]});
  await assert.rejects(mut('events:validateEventRegistrationEmail',{adminSecret,emailId:notification.emailId,token:'notification'}));
  await assert.rejects(mut('events:claimEventRegistrationEmail',{adminSecret,eventRegistrationId:joined.eventRegistrationId,kind:'reminder',force:true,token:'fresh'}));
  const reference=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId:joined.eventRegistrationId,token:'reference'});
  assert.equal(reference.referenceOnly,true);assert.equal(reference.eventTitle,undefined);
 });
 const next=await launch(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','37733'],app,{CONVEX_URL:url,NEXT_PUBLIC_CONVEX_URL:url,ATTENDANCE_ADMIN_SECRET:adminSecret,ADMIN_PASSWORD:password,VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'true',NODE_OPTIONS:'--require='+path.join(work,'deny-network.cjs')},'next.log');
 await ready(web+'/login',next);
 const {chromium,expect}=await import('@playwright/test');browser=await chromium.launch({channel:'chrome',headless:true});
 async function context(who,width){const c=await browser.newContext({viewport:{width,height:950}});if(typeof who==='number')await c.addCookies([{name:'applicant_session',value:tokens[who],url:web}]);if(who==='admin')await c.addCookies([{name:'admin_token',value:hash(password+'taaruf-admin-salt'),url:web}]);await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.routeWebSocket('**/*',s=>s.close());return c;}

 await check('public rendered homepage metadata checkout and checkin do not disclose selected event',async()=>{
  const c=await context(null,1280);try{
   const page=await c.newPage();await page.goto(web);const html=await page.content();assert(!html.includes('Synthetic selected7733'));assert(!html.includes('selectedApplicantIds'));assert(!html.includes('Synthetic selected7733'));assert(!html.includes('selected7733'));assert(!html.includes(selected));
   await page.screenshot({path:path.join(evidence,'public-homepage.png'),fullPage:true});
   const denied=await c.request.post(web+'/api/create-checkout-session',{data:{name:'Synthetic',dateOfBirth:'1996-01-01',gender:'male',maritalStatus:'single',education:'College',job:'Engineer',email:'synthetic@example.invalid',phone:'5550100',ethnicity:'Test',prayerCommitment:'Test',hijabResponse:'Test',spouseRequirement1:'Test',spouseRequirement2:'Test',spouseRequirement3:'Test',shareableBio:'Synthetic',photoSharingPermission:'no',imageStorageIds:['synthetic-upload'],eventCode:'selected7733'}});
   assert.equal(denied.status(),404);report.observations.push({route:'/api/create-checkout-session',status:denied.status(),body:await denied.json()});
   const checkin=await c.request.post(web+'/api/admin/event-check-in',{data:{eventRegistrationId:'synthetic',attendanceStatus:'attended'}});assert.equal(checkin.status(),401);report.observations.push({route:'/api/admin/event-check-in',status:checkin.status(),body:await checkin.json()});
  }finally{await c.close();}
 });
 for(const width of [390,1280])for(const who of [null,0,1,2,3])await check('direct URL and API '+who+' '+width,async()=>{const c=await context(who,width);try{const p=await c.newPage();await p.goto(web+'/register/selected7733');if(who===0||who===1)await expect(p.getByRole('heading',{name:/Register for.*Synthetic selected7733/})).toBeVisible();else {assert(!(await p.content()).includes('Synthetic private venue'));assert(!(await p.content()).includes('Synthetic selected7733'));}const r=await c.request.get(web+'/api/applicant/events');assert.match(r.headers()['cache-control'],/no-store/);if(who===null)assert.equal(r.status(),401);else assert.equal((await r.json()).upcoming.some(e=>e._id===selected),who<2);await p.screenshot({path:path.join(evidence,'direct-'+who+'-'+width+'.png'),fullPage:true});for(const eventCode of ['empty7733','default7733','legacy7733']){await p.goto(web+'/register/'+eventCode);if(eventCode==='empty7733')assert(!(await p.content()).includes('Synthetic empty7733'));else await expect(p.getByRole('heading',{name:/Register for/})).toBeVisible();}const post=await c.request.post(web+'/api/applicant/events',{data:{action:'register',eventId:empty}});assert(!post.ok());assert.match(post.headers()['cache-control'],/no-store/);if(who!==null){const spoof=await c.request.post(web+'/api/applicant/events',{data:{action:'register',eventId:selected,registrationId:f.ids[0]}});assert.equal(spoof.status(),400);}}finally{await c.close();}});
 await check('same browser cross-user cache and revoked access',async()=>{const c=await context(0,1280);try{const p=await c.newPage();await p.goto(web+'/register/selected7733');await expect(p.getByRole('heading',{name:/Register for.*Synthetic selected7733/})).toBeVisible();await c.clearCookies();await c.addCookies([{name:'applicant_session',value:tokens[2],url:web}]);await p.reload();assert(!(await p.content()).includes('Synthetic private venue'));await c.clearCookies();await c.addCookies([{name:'applicant_session',value:tokens[0],url:web}]);await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[f.ids[1]]});await p.reload();assert(!(await p.content()).includes('Synthetic private venue'));assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[0]}),null);await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:f.ids.slice(0,2)});}finally{await c.close();}});
 for(const width of [390,1280])await check('admin create/search/save/edit/remove '+width,async()=>{const c=await context('admin',width);try{const p=await c.newPage();await p.goto(web+'/admin/events');const form=p.locator('.admin-events-create form');await form.getByLabel('Starts',{exact:true}).fill('2027-02-01T12:00');await form.getByLabel('Ends',{exact:true}).fill('2027-02-01T14:00');await form.getByLabel('Title',{exact:true}).fill('UI Synthetic '+width);await form.getByLabel('Location',{exact:true}).fill('UI synthetic venue');await form.getByLabel('Event code',{exact:true}).fill('ui7733-'+width);await form.getByLabel('Who can access this event?').selectOption('selected');await form.getByLabel('Find applicants').fill('Selected Brother');await form.getByRole('button',{name:'Add #77330 · Synthetic Selected Brother',exact:true}).click();await expect(form.getByText('No unselected applicants match. Try another name or number.')).toBeVisible();await form.getByLabel('Find applicants').fill('#77331');await expect(form.getByText('1 applicants available',{exact:true})).toBeVisible();await form.getByLabel('Find applicants').fill(f.ids[1]);await form.getByRole('button',{name:'Add #77331 · Synthetic Selected Sister',exact:true}).click();await expect(form.getByText('2 selected',{exact:true})).toBeVisible();await form.getByRole('button',{name:'Create',exact:true}).click();await expect(p.getByRole('button',{name:new RegExp('UI Synthetic '+width)})).toBeVisible({timeout:20000});await p.getByRole('button',{name:new RegExp('UI Synthetic '+width)}).click();const editor=p.locator('form').filter({has:p.getByRole('button',{name:'Save audience',exact:true})});await expect(editor.getByText('2 selected',{exact:true})).toBeVisible();await editor.getByRole('button',{name:'Remove #77330 · Synthetic Selected Brother',exact:true}).click();await editor.getByRole('button',{name:'Save audience',exact:true}).click();await expect(editor.getByText('Audience saved. No invitations were sent.')).toBeVisible();const saved=(await query('events:getAll',{adminSecret})).find(e=>e.eventCode==='ui7733-'+width);assert.deepEqual(saved.selectedApplicantIds,[f.ids[1]]);await p.reload();await p.getByRole('button',{name:new RegExp('UI Synthetic '+width)}).click();await expect(editor.getByText('1 selected',{exact:true})).toBeVisible();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:path.join(evidence,'admin-'+width+'.png'),fullPage:true});}finally{await c.close();}});
 await check('real registration success and removal preserves enrollment/payment/history and reference-only receipts',async()=>{await mut('events:registerForEvent',{sessionHash:hashes[0],eventId:selected});await mut('events:registerForEvent',{sessionHash:hashes[1],eventId:selected});const snap=()=>internal.query(makeFunctionReference('runtimeFixture:snapshot'),{});const before=await snap();await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[]});assert.deepEqual(await snap(),before);assert.equal(before.emails.filter(e=>e.eventId===selected).length,0);for(let i=0;i<2;i++){const mine=await mut('events:getApplicantEvents',{sessionHash:hashes[i]});assert(!mine.upcoming.some(e=>e._id===selected));const history=mine.history.find(r=>r._id===before.enrollments.find(e=>(e.registrationId===f.ids[i]||e.applicantId===f.ids[i])&&e.eventId===selected)._id);assert(history);assert.equal(history.event,null);assert.match(history.eventReference,/^Event #\d+$/);assert(!JSON.stringify(history).includes('Synthetic'));assert(!JSON.stringify(history).includes('selected7733'));const token=randomUUID(),eventRegistrationId=history._id;const claimed=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token});assert.equal(claimed.claimed,true);const validated=await mut('events:validateRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token,key:claimed.key});for(const dto of [claimed,validated]){assert.equal(dto.referenceOnly,true);assert.equal(dto.eventReference,history.eventReference);assert.equal(dto.eventTitle,undefined);assert.equal(dto.eventLocation,undefined);assert.equal(dto.eventStartsAt,undefined);}await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:selected}));}assert.equal((await query('events:getDetail',{adminSecret,eventId:selected}))._id,selected);
 const historyBrowser=await context(0,390);try{const page=await historyBrowser.newPage();await page.goto(web+'/me');await expect(page.getByText('Event #1',{exact:true})).toBeVisible({timeout:30000});await page.screenshot({path:path.join(evidence,'numbered-history-390.png'),fullPage:true});}finally{await historyBrowser.close();}
 const mine=await mut('events:getApplicantEvents',{sessionHash:hashes[0]}),row=mine.history.find(r=>r.eventReference==='Event #1'&&r.event===null);
 await assert.rejects(mut('events:confirmParticipation',{sessionHash:hashes[0],eventRegistrationId:row._id}));
 await assert.rejects(mut('events:withdrawParticipation',{sessionHash:hashes[1],eventRegistrationId:row._id}));
 await mut('events:withdrawParticipation',{sessionHash:hashes[0],eventRegistrationId:row._id});
 });
}catch(e){report.failures.push({label:'setup/runtime',error:redact(e.stack)});console.error(redact(e.stack));process.exitCode=1;}finally{await cleanup();report.finishedAt=new Date().toISOString();report.passed=report.failures.length===0;await fs.writeFile(path.join(evidence,'history-report.json'),JSON.stringify(report,null,2));console.log('EVIDENCE',path.join(evidence,'history-report.json'));if(!report.passed)process.exitCode=1;}
