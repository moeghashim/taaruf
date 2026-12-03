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
const base=path.join(root,'.runtime-test/runs');
await fs.mkdir(base,{recursive:true});
const work=await fs.mkdtemp(path.join(base,'run-')),app=path.join(work,'app');
const url='http://127.0.0.1:47733',web='http://127.0.0.1:37733';
const binary=path.join(root,'.runtime-test/convex-local-backend');
const secret=randomBytes(32).toString('hex'),name='selected7733-'+randomUUID(),adminSecret='synthetic-selected7733',password='synthetic-password7733';
const hash=x=>createHash('sha256').update(x).digest('hex');
const env={PATH:process.env.PATH,HOME:work,TMPDIR:work,DISABLE_BEACON:'true',SENTRY_DSN:'',NEXT_TELEMETRY_DISABLED:'1',CONVEX_OVERRIDE_ACCESS_TOKEN:'synthetic-never-cloud',CONVEX_PROVISION_HOST:'http://127.0.0.1:1'};
const report={startedAt:new Date().toISOString(),checks:[],failures:[],isolation:{freshDatabase:true,projectEnvRead:false,backendOutboundProxy:'http://127.0.0.1:1',syntheticOnly:true,ports:[47733,47734,37733]},conflicts:[]};
const evidence='~/.no-mistakes/evidence/01M8YX1QV8A39T73XJR6R6C81Q'; await fs.mkdir(evidence,{recursive:true}); report.sourceCommit=commandSource(); function commandSource(){return spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim();} report.observations=[]; let adminKey,browser;const processes=[];
function redact(x){return String(x).replaceAll(secret,'[redacted]').replaceAll(adminKey||secret,'[redacted]');}
function command(exe,args,cwd=app){const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',maxBuffer:30e6});if(r.status!==0)throw Error(redact(r.stderr||r.stdout));return r.stdout;}
async function launch(exe,args,cwd,extra,logname){const f=await fs.open(path.join(work,logname),'a');const p=spawn(exe,args,{cwd,env:{...env,...extra},detached:true,stdio:['ignore',f.fd,f.fd]});processes.push(p);await f.close();return p;}
async function cleanup(){if(browser)await Promise.race([browser.close().catch(()=>{}),new Promise(r=>setTimeout(r,5000))]);for(const p of processes.reverse()){try{process.kill(-p.pid,'SIGTERM');}catch{}await Promise.race([new Promise(r=>p.exitCode!==null?r():p.once('exit',r)),new Promise(r=>setTimeout(r,5000))]);try{process.kill(-p.pid,'SIGKILL');}catch{}}}
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{cleanup().finally(()=>process.exit(130));});
async function ready(endpoint,p){for(let i=0;i<180;i++){if(p.exitCode!==null)throw Error('service exited '+p.exitCode);try{if((await fetch(endpoint)).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw Error('startup timeout '+endpoint);}
async function management(endpoint,body){const r=await fetch(url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Convex '+adminKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert(r.ok);const text=await r.text();return text?JSON.parse(text):null;}
async function check(label,fn){try{await fn();report.checks.push(label);console.log('PASS',label);}catch(e){report.failures.push({label,error:redact(e.stack)});console.error('FAIL',label,redact(e.message));}}
const fixture=`import {GenericId} from 'convex/values';
export const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>{await ctx.db.patch(a.id as any,a.patch);}});
export const insert=internalMutation({args:{table:v.string(),value:v.any()},handler:async(ctx,a)=>ctx.db.insert(a.table as any,a.value)});
export const dump=internalQuery({args:{table:v.string()},handler:async(ctx,a)=>ctx.db.query(a.table as any).collect()});
import {internalMutation,internalQuery} from './_generated/server';
import {v} from 'convex/values';
export const seed=internalMutation({args:{hashes:v.array(v.string())},handler:async(ctx,a)=>{const ids=[];const now=Date.now();for(let i=0;i<4;i++){const id=await ctx.db.insert('registrations',{name:['Synthetic Selected Brother','Synthetic Selected Sister','Synthetic Other Brother','Synthetic Other Sister'][i],publicApplicantNumber:77330+i,gender:i%2?'female':'male',age:30,maritalStatus:'single',education:'College',job:'Engineer',email:'runtime7733-'+i+'@example.invalid',phone:'5550100999',shareableBio:'Synthetic bio',paymentStatus:'paid',amountPaid:1000,stripeSessionId:'synthetic-local-'+i,adminNotes:'Synthetic preserved admin audit',status:'approved',profileCompletionStatus:'completed',searchStatus:'active',backgroundMatchmakingOptIn:true,createdAt:now});ids.push(id);await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:a.hashes[i],expiresAt:now+86400000,createdAt:now});}const legacy=await ctx.db.insert('events',{title:'Legacy Synthetic Public',eventCode:'legacy7733',eventMonth:'2027-01',series:'1plus1_match',location:'Synthetic venue',startsAt:now+86400000,endsAt:now+90000000,status:'scheduled',maleCapacity:10,femaleCapacity:10,createdAt:now,updatedAt:now});return {ids,legacy};}});
export const expiringSession=internalMutation({args:{registrationId:v.id('registrations'),sessionHash:v.string()},handler:async(ctx,a)=>{const now=Date.now(),expiresAt=now+3000;await ctx.db.insert('applicantSessions',{...a,createdAt:now,expiresAt});return expiresAt;}});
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
 const query=(n,a)=>publicClient.query(makeFunctionReference(n),a),mut=async(n,a)=>{try{const r=await publicClient.mutation(makeFunctionReference(n),a);report.observations.push({operation:n,args:Object.fromEntries(Object.entries(a).filter(([k])=>!['adminSecret','sessionHash','token'].includes(k))),result:r});return r;}catch(e){report.observations.push({operation:n,error:redact(e.message)});throw e;}};
 const tokens=Array.from({length:4},()=>randomUUID()),hashes=tokens.map(hash);
 const f=await internal.mutation(makeFunctionReference('runtimeFixture:seed'),{hashes});
 const startsAt=Date.now()+2*86400000,endsAt=startsAt+3600000;
 async function create(code,extra={}){return (await mut('events:create',{adminSecret,title:'Synthetic '+code,eventCode:code,eventMonth:'2027-01',location:'Synthetic private venue',startsAt,endsAt,status:'scheduled',...extra})).eventId;}
 const selected=await create('selected7733',{visibility:'selected',selectedApplicantIds:f.ids.slice(0,2)}),empty=await create('empty7733',{visibility:'selected',selectedApplicantIds:[]}),normal=await create('default7733',{visibility:'default'});
 await check('backend anonymous/default/legacy/empty',async()=>{assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733'}),null);assert.equal(await mut('events:getPublicByCode',{eventCode:'empty7733'}),null);for(const eventCode of ['legacy7733','default7733'])assert(await mut('events:getPublicByCode',{eventCode}));const active=await query('events:getPublicActive',{});assert(!active.some(e=>[selected,empty].includes(e._id)));});
 for(let i=0;i<4;i++)await check('backend '+['selected male','selected female','unselected male','unselected female'][i],async()=>{const d=await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[i]});assert.equal(Boolean(d),i<2);const mine=await mut('events:getApplicantEvents',{sessionHash:hashes[i]});assert.equal(mine.upcoming.some(e=>e._id===selected),i<2);assert(!mine.upcoming.some(e=>e._id===empty));assert(mine.upcoming.some(e=>e._id===f.legacy));assert(mine.upcoming.some(e=>e._id===normal));if(i>=2)await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:selected}));await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:empty}));});
 await check('identical direct reads expire without database writes',async()=>{const sessionHash=hash(randomUUID());const expiresAt=await internal.mutation(makeFunctionReference('runtimeFixture:expiringSession'),{registrationId:f.ids[0],sessionHash});const args={eventCode:'selected7733',sessionHash};assert(await mut('events:getPublicByCode',args));assert((await mut('events:getApplicantEvents',{sessionHash})).upcoming.some(e=>e._id===selected));await new Promise(r=>setTimeout(r,Math.max(0,expiresAt-Date.now()+100)));assert.equal(await mut('events:getPublicByCode',args),null);await assert.rejects(mut('events:getApplicantEvents',{sessionHash}));});
 await check('admin retains access and unauthenticated admin denied',async()=>{assert.equal((await query('events:getDetail',{adminSecret,eventId:empty}))._id,empty);await assert.rejects(query('events:getDetail',{eventId:selected}));});
 const next=await launch(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','37733'],app,{CONVEX_URL:url,NEXT_PUBLIC_CONVEX_URL:url,ATTENDANCE_ADMIN_SECRET:adminSecret,ADMIN_PASSWORD:password,VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'true',NODE_OPTIONS:'--require='+path.join(work,'deny-network.cjs')},'next.log');
 await ready(web+'/login',next);
 const {chromium,expect}=await import('@playwright/test');browser=await chromium.launch({channel:'chrome',headless:true});
 async function context(who,width){const c=await browser.newContext({viewport:{width,height:950}});if(typeof who==='number')await c.addCookies([{name:'applicant_session',value:tokens[who],url:web}]);if(who==='admin')await c.addCookies([{name:'admin_token',value:hash(password+'taaruf-admin-salt'),url:web}]);await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await c.routeWebSocket('**/*',s=>s.close());return c;}
 for(const width of [390,1280])for(const who of [null,0,1,2,3])await check('direct URL and API '+who+' '+width,async()=>{const c=await context(who,width);try{const p=await c.newPage();await p.goto(web+'/register/selected7733');if(who===0||who===1)await expect(p.getByRole('heading',{name:/Register for.*Synthetic selected7733/})).toBeVisible();else {assert(!(await p.content()).includes('Synthetic private venue'));assert(!(await p.content()).includes('Synthetic selected7733'));}const r=await c.request.get(web+'/api/applicant/events');assert.match(r.headers()['cache-control'],/no-store/);if(who===null)assert.equal(r.status(),401);else assert.equal((await r.json()).upcoming.some(e=>e._id===selected),who<2);await p.screenshot({path:path.join(evidence,'direct-'+who+'-'+width+'.png'),fullPage:true});for(const eventCode of ['empty7733','default7733','legacy7733']){await p.goto(web+'/register/'+eventCode);if(eventCode==='empty7733')assert(!(await p.content()).includes('Synthetic empty7733'));else await expect(p.getByRole('heading',{name:/Register for/})).toBeVisible();}const post=await c.request.post(web+'/api/applicant/events',{data:{action:'register',eventId:empty}});assert(!post.ok());assert.match(post.headers()['cache-control'],/no-store/);if(who!==null){const spoof=await c.request.post(web+'/api/applicant/events',{data:{action:'register',eventId:selected,registrationId:f.ids[0]}});assert.equal(spoof.status(),400);}}finally{await c.close();}});
 await check('same browser cross-user cache and revoked access',async()=>{const c=await context(0,1280);try{const p=await c.newPage();await p.goto(web+'/register/selected7733');await expect(p.getByRole('heading',{name:/Register for.*Synthetic selected7733/})).toBeVisible();await c.clearCookies();await c.addCookies([{name:'applicant_session',value:tokens[2],url:web}]);await p.reload();assert(!(await p.content()).includes('Synthetic private venue'));await c.clearCookies();await c.addCookies([{name:'applicant_session',value:tokens[0],url:web}]);await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[f.ids[1]]});await p.reload();assert(!(await p.content()).includes('Synthetic private venue'));assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[0]}),null);await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:f.ids.slice(0,2)});}finally{await c.close();}});
 for(const width of [390,1280])await check('admin create/search/save/edit/remove '+width,async()=>{const c=await context('admin',width);try{const p=await c.newPage();await p.goto(web+'/admin/events');const form=p.locator('.admin-events-create form');await form.getByLabel('Starts',{exact:true}).fill('2027-02-01T12:00');await form.getByLabel('Ends',{exact:true}).fill('2027-02-01T14:00');await form.getByLabel('Title',{exact:true}).fill('UI Synthetic '+width);await form.getByLabel('Location',{exact:true}).fill('UI synthetic venue');await form.getByLabel('Event code',{exact:true}).fill('ui7733-'+width);await form.getByLabel('Who can access this event?').selectOption('selected');await form.getByLabel('Find applicants').fill('Selected Brother');await form.getByRole('button',{name:'Add #77330 · Synthetic Selected Brother',exact:true}).click();await expect(form.getByText('No unselected applicants match. Try another name or number.')).toBeVisible();await form.getByLabel('Find applicants').fill('#77331');await expect(form.getByText('1 applicants available',{exact:true})).toBeVisible();await form.getByLabel('Find applicants').fill(f.ids[1]);await form.getByRole('button',{name:'Add #77331 · Synthetic Selected Sister',exact:true}).click();await expect(form.getByText('2 selected',{exact:true})).toBeVisible();await form.getByRole('button',{name:'Create',exact:true}).click();await expect(p.getByRole('button',{name:new RegExp('UI Synthetic '+width)})).toBeVisible({timeout:20000});await p.getByRole('button',{name:new RegExp('UI Synthetic '+width)}).click();const editor=p.locator('form').filter({has:p.getByRole('button',{name:'Save audience',exact:true})});await expect(editor.getByText('2 selected',{exact:true})).toBeVisible();await editor.getByRole('button',{name:'Remove #77330 · Synthetic Selected Brother',exact:true}).click();await editor.getByRole('button',{name:'Save audience',exact:true}).click();await expect(editor.getByText('Audience saved. No invitations were sent.')).toBeVisible();const saved=(await query('events:getAll',{adminSecret})).find(e=>e.eventCode==='ui7733-'+width);assert.deepEqual(saved.selectedApplicantIds,[f.ids[1]]);await p.reload();await p.getByRole('button',{name:new RegExp('UI Synthetic '+width)}).click();await expect(editor.getByText('1 selected',{exact:true})).toBeVisible();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:path.join(evidence,'admin-'+width+'.png'),fullPage:true});}finally{await c.close();}});
 await check('real registration success and removal preserves enrollment/payment/history and reference-only receipts',async()=>{await mut('events:registerForEvent',{sessionHash:hashes[0],eventId:selected});await mut('events:registerForEvent',{sessionHash:hashes[1],eventId:selected});const snap=()=>internal.query(makeFunctionReference('runtimeFixture:snapshot'),{});const before=await snap();await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[]});assert.deepEqual(await snap(),before);assert.equal(before.emails.length,0);for(let i=0;i<2;i++){const mine=await mut('events:getApplicantEvents',{sessionHash:hashes[i]});assert(!mine.upcoming.some(e=>e._id===selected));const history=mine.history.find(r=>r._id===before.enrollments.find(e=>e.registrationId===f.ids[i]||e.applicantId===f.ids[i])._id);assert(history);assert.equal(history.event,null);assert.match(history.eventReference,/^Event #\d+$/);assert(!JSON.stringify(history).includes('Synthetic'));assert(!JSON.stringify(history).includes('selected7733'));const token=randomUUID(),eventRegistrationId=history._id;const claimed=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token});assert.equal(claimed.claimed,true);const validated=await mut('events:validateRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token,key:claimed.key});for(const dto of [claimed,validated]){assert.equal(dto.referenceOnly,true);assert.equal(dto.eventReference,history.eventReference);assert.equal(dto.eventTitle,undefined);assert.equal(dto.eventLocation,undefined);assert.equal(dto.eventStartsAt,undefined);}await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:selected}));}assert.equal((await query('events:getDetail',{adminSecret,eventId:selected}))._id,selected);});
 const edit=(id,patch)=>internal.mutation(makeFunctionReference('runtimeFixture:edit'),{id,patch});
 const insert=(table,value)=>internal.mutation(makeFunctionReference('runtimeFixture:insert'),{table,value});
 const dump=table=>internal.query(makeFunctionReference('runtimeFixture:dump'),{table});
 await check('selected eligibility rejection and failed background checks, both genders',async()=>{
   await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:f.ids.slice(0,2)});
   for(let i=0;i<2;i++)for(const patch of [{status:'rejected'},{backgroundCheck:'failed'}]){
     await edit(f.ids[i],patch);
     assert.equal(await mut('events:getPublicByCode',{eventCode:'selected7733',sessionHash:hashes[i]}),null);
     assert(!(await mut('events:getApplicantEvents',{sessionHash:hashes[i]})).upcoming.some(e=>e._id===selected));
     await assert.rejects(mut('events:registerForEvent',{sessionHash:hashes[i],eventId:selected}));
     await edit(f.ids[i],{status:'approved',backgroundCheck:'passed'});
   }
 });
 await check('admin audience validation rejects wrong secret and duplicate IDs without writes',async()=>{
   const before=await query('events:getDetail',{adminSecret,eventId:selected});
   await assert.rejects(mut('events:update',{adminSecret:'wrong',eventId:selected,selectedApplicantIds:[]}));
   await assert.rejects(mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[f.ids[0],f.ids[0]]}));
   assert.deepEqual(await query('events:getDetail',{adminSecret,eventId:selected}),before);
 });
 await check('selected audience does not bypass draft, time, profile or capacity rules',async()=>{
   const id=await create('boundaries7733',{visibility:'selected',selectedApplicantIds:f.ids,maleCapacity:1,femaleCapacity:1});
   for(const patch of [{status:'draft'},{status:'scheduled',registrationOpensAt:Date.now()+86400000},{registrationOpensAt:0,registrationClosesAt:Date.now()-1000}]){
     await edit(id,patch);await assert.rejects(mut('events:registerForEvent',{eventId:id,sessionHash:hashes[0]}));
   }
   await edit(id,{status:'scheduled',registrationOpensAt:0,registrationClosesAt:Date.now()+86400000});
   await edit(f.ids[0],{profileCompletionStatus:'not_started'});
   await assert.rejects(mut('events:registerForEvent',{eventId:id,sessionHash:hashes[0]}));
   await edit(f.ids[0],{profileCompletionStatus:'completed'});
   const first=await mut('events:registerForEvent',{eventId:id,sessionHash:hashes[0]});assert.equal(first.registrationStatus,'pending');
   const second=await mut('events:registerForEvent',{eventId:id,sessionHash:hashes[2]});assert.equal(second.registrationStatus,'waitlisted');
   const before=await dump('eventRegistrations');await mut('events:update',{adminSecret,eventId:id,selectedApplicantIds:[f.ids[2]]});assert.deepEqual(await dump('eventRegistrations'),before);
 });
 await check('fresh notification and named receipt validation serialize revocation and uncertain reconciliation',async()=>{
   const id=await create('send7733',{visibility:'selected',selectedApplicantIds:[f.ids[0]]});
   const {eventRegistrationId}=await mut('events:registerForEvent',{eventId:id,sessionHash:hashes[0]});
   const claim=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token:'first'});
   const args={adminSecret,eventRegistrationId,key:claim.key,token:'first'};
   const [validation,removal]=await Promise.allSettled([mut('events:validateRegistrationReceivedEmail',args),mut('events:update',{adminSecret,eventId:id,selectedApplicantIds:[]})]);
   assert.equal(validation.status,'fulfilled');
   if(removal.status==='fulfilled'){assert.equal(validation.value.referenceOnly,true);assert.equal(validation.value.eventTitle,undefined);}
   else {
     assert.equal(validation.value.referenceOnly,false);
     await mut('events:recordRegistrationReceivedEmailFailure',{...args,error:'synthetic provider timeout',uncertain:true});
     await assert.rejects(mut('events:update',{adminSecret,eventId:id,selectedApplicantIds:[]}));
     await assert.rejects(mut('events:reconcileSensitiveEventSend',{adminSecret,key:claim.key,token:'first',outcome:'not_accepted',senderTerminated:false,evidence:'Synthetic timeout is not proof'}));
     await mut('events:reconcileSensitiveEventSend',{adminSecret,key:claim.key,token:'first',outcome:'not_accepted',senderTerminated:true,evidence:'Synthetic sender terminated before contacting provider; no provider was called'});
     await mut('events:update',{adminSecret,eventId:id,selectedApplicantIds:[]});
     const retry=await mut('events:claimRegistrationReceivedEmail',{adminSecret,eventRegistrationId,token:'retry'});
     const safe=await mut('events:validateRegistrationReceivedEmail',{adminSecret,eventRegistrationId,key:retry.key,token:'retry'});assert.equal(safe.referenceOnly,true);assert.equal(safe.eventTitle,undefined);
   }
   await assert.rejects(mut('events:claimEventRegistrationEmail',{adminSecret,eventRegistrationId,kind:'reminder'}));
 });
 await check('both genders cannot look up or charge quota for an excluded target, and old relationship tokens revoke',async()=>{
   const id=await create('interest7733',{visibility:'selected',selectedApplicantIds:[f.ids[0],f.ids[1]]});
   await edit(id,{interestSubmissionsEnabled:true});
   for(let i=0;i<2;i++){
     const {eventRegistrationId}=await mut('events:registerForEvent',{eventId:id,sessionHash:hashes[i]});
     await edit(eventRegistrationId,{registrationStatus:'approved',confirmationStatus:'confirmed',attendanceStatus:'attended'});
     const args={sessionHash:hashes[i],applicantNumber:77330+(i===0?3:2),expectedEventId:id};
     assert.equal((await mut('applicantInterests:lookupInterestName',args)).firstName,null);
     const before=await dump('interests');await assert.rejects(mut('applicantInterests:submitInterestNumber',{...args,photoConsent:'no'}));assert.deepEqual(await dump('interests'),before);
   }
   const args={sessionHash:hashes[0],applicantNumber:77331,expectedEventId:id,photoConsent:'no'};
   assert.equal((await mut('applicantInterests:lookupInterestName',{sessionHash:hashes[0],applicantNumber:77331,expectedEventId:id})).firstName,'Synthetic');
   const relation=await mut('applicantInterests:submitInterestNumber',args);
   const row=(await dump('interests')).find(r=>r._id===relation.interestId);assert.equal(row.senderPhotoConsent,'no');
   await mut('profileShares:create',{adminSecret,ownerRegistrationId:f.ids[0],recipientRegistrationId:f.ids[1],interestId:relation.interestId,includeImages:false,shareToken:'synthetic-old-token'});
   assert(await query('profileShares:getByShareToken',{shareToken:'synthetic-old-token'}));
   await mut('events:update',{adminSecret,eventId:id,selectedApplicantIds:[f.ids[0]]});
   assert.equal(await query('profileShares:getByShareToken',{shareToken:'synthetic-old-token'}),null);
   await assert.rejects(mut('applicantInterests:submitInterestNumber',args));
   await assert.rejects(query('applicantInterests:getDashboard',{sessionHash:hashes[0],connectionId:relation.interestId}));
   assert.deepEqual((await dump('interests')).find(r=>r._id===relation.interestId),row);
 });
 await check('removed applicant sees numbered history in portal and can only withdraw own enrollment',async()=>{
   await mut('events:update',{adminSecret,eventId:selected,selectedApplicantIds:[]});
   const mine=await mut('events:getApplicantEvents',{sessionHash:hashes[0]});
   const history=mine.history.find(r=>r.event===null&&r.eventReference);assert(history);
   const c=await context(0,390);try{const p=await c.newPage();await p.goto(web+'/me');await expect(p.getByText(history.eventReference,{exact:true}).first()).toBeVisible({timeout:30000});assert(!(await p.content()).includes('Synthetic selected7733'));await p.screenshot({path:path.join(evidence,'numbered-history-mobile.png'),fullPage:true});}finally{await c.close();}
   await assert.rejects(mut('events:withdrawParticipation',{sessionHash:hashes[2],eventRegistrationId:history._id}));
   await assert.rejects(mut('events:confirmParticipation',{sessionHash:hashes[0],eventRegistrationId:history._id}));
   await mut('events:withdrawParticipation',{sessionHash:hashes[0],eventRegistrationId:history._id});
   assert.equal((await dump('eventRegistrations')).find(r=>r._id===history._id).registrationStatus,'withdrawn');
 });

}catch(e){report.failures.push({label:'setup/runtime',error:redact(e.stack)});console.error(redact(e.stack));process.exitCode=1;}finally{await cleanup(); for(const log of ['backend.log','next.log']){try{await fs.writeFile(path.join(evidence,log),redact(await fs.readFile(path.join(work,log),'utf8')));}catch{}} report.finishedAt=new Date().toISOString();report.passed=report.failures.length===0;await fs.writeFile(path.join(evidence,'runtime-report.json'),JSON.stringify(report,null,2));console.log('EVIDENCE',path.join(evidence,'runtime-report.json'));if(!report.passed)process.exitCode=1;}
