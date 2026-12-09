// Real local backend + copied Next app. No project env reads or cloud fallback.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
const root=process.cwd();
const evidence='~/.no-mistakes/evidence/01M8Z25TA3PTP38QWAJZRG8ZJN';
const require=createRequire(path.join(root,'package.json'));
const deps=path.dirname(path.dirname(require.resolve('convex/package.json')));
const {ConvexHttpClient}=require('convex/browser'),{makeFunctionReference}=require('convex/server');
const {chromium,expect}=require('@playwright/test');
const base=path.join(root,'privateops/runtime7843');await fs.mkdir(base,{recursive:true});
const work=await fs.mkdtemp(path.join(base,'run-')),app=path.join(work,'app');
const tlsOrigin='https://127.0.0.1:47846';
const ports=[47843,47844,3784,47845,47846],url='http://127.0.0.1:47843',web='http://127.0.0.1:3784',proxy='http://127.0.0.1:47845';
const binary=process.env.HOLD7843_BACKEND;
assert(binary && path.isAbsolute(binary),'Set HOLD7843_BACKEND to the pinned convex-local-backend absolute path');
const secret=randomBytes(32).toString('hex'),name='hold7843-'+randomUUID(),adminSecret='synthetic-hold7843';
const env={PATH:process.env.PATH,HOME:work,TMPDIR:work,DISABLE_BEACON:'true',SENTRY_DSN:'',NEXT_TELEMETRY_DISABLED:'1',CONVEX_OVERRIDE_ACCESS_TOKEN:'synthetic-never-cloud',CONVEX_PROVISION_HOST:'http://127.0.0.1:1',HTTP_PROXY:proxy,HTTPS_PROXY:proxy,ALL_PROXY:proxy,NO_PROXY:'127.0.0.1,localhost'};
const report={startedAt:new Date().toISOString(),command:'node ops/hold7843-runtime.mjs',work,ports,checks:[],blockedOutbound:[],status:'running',sourceHashes:{},coveragePending:[]};
const children=[];let browser,deny,tlsBridge,adminKey;
const hash=x=>createHash('sha256').update(x).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function free(port){const s=net.createServer();await new Promise((r,j)=>s.once('error',j).listen(port,'127.0.0.1',r));await new Promise(r=>s.close(r));}
async function proc(exe,args,cwd,extra={}){const log=await fs.open(path.join(work,path.basename(exe)+'-'+children.length+'.log'),'a');const p=spawn(exe,args,{cwd,env:{...env,...extra},stdio:['ignore',log.fd,log.fd]});children.push(p);await log.close();p.on('error',e=>{report.processError=String(e)});return p;}
async function run(exe,args,cwd){const p=await proc(exe,args,cwd);const [code]=await once(p,'exit');assert.equal(code,0,'command failed; see runtime logs');}
async function ready(address,p){for(let i=0;i<180;i++){assert.equal(p.exitCode,null,'server exited');try{if((await fetch(address)).ok)return;}catch{}await sleep(500);}throw Error('startup timeout '+address);}
async function check(label,fn){try{await fn();report.checks.push({label,status:'passed'});console.log('PASS',label);}catch(e){report.checks.push({label,status:'failed',error:String(e)});console.error('FAIL',label,String(e));}}
async function copyTree(rel){const source=path.join(root,rel),target=path.join(app,rel);try{await fs.access(source);}catch{return;}await fs.cp(source,target,{recursive:true,filter:s=>!path.basename(s).startsWith('.env')&&!s.includes('/node_modules/')});}
async function hashes(dir,prefix=''){const out={};for(const entry of await fs.readdir(dir,{withFileTypes:true})){const rel=path.join(prefix,entry.name);if(entry.isDirectory())Object.assign(out,await hashes(path.join(dir,entry.name),rel));else if(entry.isFile())out[rel]=hash(await fs.readFile(path.join(dir,entry.name)));}return out;}
try{
 for(const p of ports)await free(p);
 // A per-run local trust anchor, never an insecure TLS override or app-source change.
 const ca=path.join(work,'local-ca.pem'),keyFile=path.join(work,'local-key.pem');
 const cert=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',keyFile,'-out',ca,'-days','1','-subj','/CN=hold7843 isolated loopback','-addext','subjectAltName=IP:127.0.0.1'],{env,encoding:'utf8'});assert.equal(cert.status,0,'local CA generation');await fs.chmod(keyFile,0o600);
 tlsBridge=https.createServer({key:await fs.readFile(keyFile),cert:await fs.readFile(ca)},(req,res)=>{const upstream=http.request({hostname:'127.0.0.1',port:47843,path:req.url,method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});upstream.on('error',()=>{res.writeHead(502);res.end();});req.pipe(upstream);});await new Promise(r=>tlsBridge.listen(47846,'127.0.0.1',r));
 const tlsAgent=new https.Agent({ca:await fs.readFile(ca)});
 async function localStorageFetch(address,options={}){assert.equal(new URL(address).origin,tlsOrigin);return new Promise((resolve,reject)=>{const req=https.request(address,{agent:tlsAgent,method:options.method||'GET',headers:options.headers},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const bytes=Buffer.concat(chunks);resolve({ok:res.statusCode>=200&&res.statusCode<300,arrayBuffer:async()=>bytes,json:async()=>JSON.parse(bytes.toString())});});});req.on('error',reject);req.end(options.body);});}
 report.binarySha256=hash(await fs.readFile(binary));assert.equal(report.binarySha256,'c20e92b96ec806211410938c58d9321251d784984eb2a9c62e527a322b955d92');
 deny=http.createServer((req,res)=>{report.blockedOutbound.push(req.url);res.writeHead(403);res.end('External network denied');});deny.on('connect',(req,socket)=>{report.blockedOutbound.push(req.url);socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');});await new Promise(r=>deny.listen(47845,'127.0.0.1',r));
 await fs.mkdir(app);for(const rel of ['convex','src','public','package.json','package-lock.json','tsconfig.json','next-env.d.ts','next.config.ts','postcss.config.mjs','vitest.config.ts'])await copyTree(rel);
 for(const rel of ['convex','src']){const original=await hashes(path.join(root,rel));const copied=await hashes(path.join(app,rel));assert.deepEqual(copied,original,'source changed during copy; rerun after stabilization');for(const [f,h]of Object.entries(copied))report.sourceHashes[rel+'/'+f]=h;}
 await fs.symlink(deps,path.join(app,'node_modules'));await fs.copyFile(path.join(root,'ops/hold7843-fixture.ts.txt'),path.join(app,'convex/runtimeFixture.ts'));await fs.appendFile(path.join(app,'convex/runtimeFixture.ts'),`\nimport {finalParticipants} from './finalRequest';\nexport const reminderEligible=internalQuery({args:{id:v.id('interests'),recipientId:v.id('registrations')},handler:async(ctx,a)=>{try{await finalParticipants(ctx,a.id,a.recipientId);return true;}catch{return false;}}});\nexport const removeContactGate=internalMutation({args:{id:v.id('matches')},handler:async(ctx,a)=>ctx.db.patch(a.id,{contactGate:undefined})});`);await fs.writeFile(path.join(work,'empty.env'),'');
 report.fixtureSha256=hash(await fs.readFile(path.join(app,'convex/runtimeFixture.ts')));report.harnessSha256=hash(await fs.readFile(path.join(root,'ops/hold7843-runtime.mjs')));
 report.sourceCommit=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim();
 const key=spawnSync(binary,['keygen','admin-key','--instance-name',name,'--instance-secret',secret],{env,encoding:'utf8'});assert.equal(key.status,0);adminKey=key.stdout.trim();
 const backend=await proc(binary,['--interface','127.0.0.1','--port','47843','--site-proxy-port','47844','--convex-origin',tlsOrigin,'--convex-site','http://127.0.0.1:47844','--disable-beacon','--control-plane-url','http://127.0.0.1:1','--convex-http-proxy',proxy,'--instance-name',name,'--instance-secret',secret,'--local-storage',path.join(work,'storage'),path.join(work,'fresh.sqlite3')],work);await ready(url+'/instance_name',backend);assert.equal(await (await fetch(url+'/instance_name')).text(),name);
 async function admin(endpoint,body){const r=await fetch(url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Convex '+adminKey,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});assert(r.ok,endpoint+': '+r.status);const text=await r.text();return text?JSON.parse(text):null;}
 assert.deepEqual(await admin('/api/list_environment_variables'),{environmentVariables:{}});await admin('/api/update_environment_variables',{changes:[{name:'ATTENDANCE_ADMIN_SECRET',value:adminSecret}]});
 report.isolation={freshDB:true,copiedApp:true,envFilesExcluded:true,rootDependenciesReadOnly:deps,bind:'127.0.0.1',outboundDenyProxy:proxy,onlySyntheticCredentials:true};
 await run(process.execPath,[path.join(deps,'convex/bin/main.js'),'dev','--once','--url',url,'--admin-key',adminKey,'--env-file',path.join(work,'empty.env'),'--typecheck','disable','--codegen','disable','--tail-logs','disable'],app);
 const client=new ConvexHttpClient(url);client.setAdminAuth(adminKey);const mut=(n,a)=>client.mutation(makeFunctionReference(n),a),query=(n,a)=>client.query(makeFunctionReference(n),a);
 const next=await proc(process.execPath,[path.join(deps,'next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','3784'],app,{NODE_EXTRA_CA_CERTS:ca,CONVEX_URL:tlsOrigin,NEXT_PUBLIC_CONVEX_URL:tlsOrigin,ATTENDANCE_ADMIN_SECRET:adminSecret,VERCEL_ENV:'preview',PREVIEW_BACKEND_ISOLATED:'true'});await ready(web+'/dashboard',next);
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update']});
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=','base64');
 const uploadUrl=await mut('runtimeFixture:upload',{});assert(['127.0.0.1','localhost'].includes(new URL(uploadUrl).hostname));const uploaded=await localStorageFetch(uploadUrl,{method:'POST',headers:{'Content-Type':'image/png'},body:png});assert(uploaded.ok);const {storageId}=await uploaded.json();report.syntheticPhoto={storageId,sha256:hash(png)};
 const photoFor=scope=>hash(JSON.stringify([scope.interestId?'interest':scope.matchId?'match':'share',scope.interestId??scope.matchId??scope.shareToken,storageId]));
 async function seed(mode,lateScenario=false){const tokens=Array.from({length:6},()=>randomUUID()),hs=tokens.map(hash),reviewToken=randomBytes(32).toString('hex');return {...await mut('runtimeFixture:seed',{mode,hashes:hs,tokenHash:hash(reviewToken),storageId,lateScenario}),mode,tokens,hashes:hs,reviewToken};}
 const snapshot=f=>query('runtimeFixture:snapshot',{ids:f.ids,connections:f.connections});
 function action(f,who,c=0){const x=f.connections[c];return f.mode==='matchmaker'?['matchmakerMatching:approve',{sessionHash:f.hashes[who],matchId:x.matchId}]:f.mode==='female'?[who===x.male?'femaleInterestWorkflow:brotherFinal':'femaleInterestWorkflow:confirm',{sessionHash:f.hashes[who],interestId:x.interestId,...(who===x.male?{approved:true}:{confirmed:true})}]:['applicantInterests:giveFinalApproval',{sessionHash:f.hashes[who],interestId:x.interestId,approved:true}];}
 const approve=(f,w,c=0,extra={confirmationAcknowledged:true})=>{const[n,a]=action(f,w,c);return mut(n,{...a,...extra});};
 async function dto(f,w,c=0){const x=f.connections[c];if(f.mode==='matchmaker')return(await query('matchmakerMatching:getMine',{sessionHash:f.hashes[w]})).matches.find(m=>m._id===x.matchId);if(f.mode==='female'){const rows=await query('femaleInterestWorkflow:getDashboard',{sessionHash:f.hashes[w]});return rows.find(m=>m.interestId===x.interestId);}const d=await query('applicantInterests:getDashboard',{sessionHash:f.hashes[w]});return [...d.inbound,...d.outbound].find(m=>m.interestId===x.interestId);}
 function neutral(d){assert(d,'held card retained');assert(['held','reopen_available'].includes(d.holdStatus),'held status required');assert(!/SECRET_|5550100999|example.invalid|shareableBio|imageStorageIds|"images":\[\{/.test(JSON.stringify(d)),'held card leaks profile/contact');}
 const note=()=>({decisionNote:'PRIVATE_REASON_7843',decisionRequestId:randomUUID()});
 const close=(f,w,c=0,n=note())=>mut(f.mode==='matchmaker'?'matchmakerMatching:closeConnection':'applicantInterests:closeConnection',{sessionHash:f.hashes[w],...(f.mode==='matchmaker'?{matchId:f.connections[c].matchId}:{interestId:f.connections[c].interestId}),...n});
 const reopen=(f,w,c)=>mut(f.mode==='matchmaker'?'matchmakerMatching:reopenHeldConnection':'applicantInterests:reopenHeldConnection',{sessionHash:f.hashes[w],...(f.mode==='matchmaker'?{matchId:f.connections[c].matchId}:{interestId:f.connections[c].interestId})});
 async function pageFor(f,w,width,token=false){const context=await browser.newContext({viewport:{width,height:950}});await context.addCookies([{name:'applicant_session',value:f.tokens[w],url:web}]);await context.route('**/*',r=>{const u=new URL(r.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)&&[3784,47843,47844].includes(Number(u.port))?r.continue():r.abort();});await context.routeWebSocket('**/*',s=>s.close());const page=await context.newPage();const c=f.connections[0];await page.goto(web+(f.mode==='matchmaker'?'/me?matchmaker='+c.matchId+'#matchmaker-matching':f.mode==='female'?(token?'/dashboard':'/me')+'?femaleReview='+c.interestId+(token?'&reviewToken='+f.reviewToken:''):'#PLACEHOLDER').replace('#PLACEHOLDER','/me?connection='+c.interestId+'#applicant-interests'));return {context,page};}

 for(const mode of ['event','female','matchmaker'])for(const who of [0,1])await check(mode+'/'+who+'/paused held connection explicitly reopens without resume or old consent',async()=>{
  const f=await seed(mode),c=f.connections[0],alt=who===0?1:2;
  const id=mode==='matchmaker'?c.matchId:await mut('runtimeFixture:legacyMatch',{interestId:c.interestId});
  if(mode==='matchmaker')await mut('runtimeFixture:edit',{id,patch:{maleMatchmakerApprovalAt:1,femaleMatchmakerApprovalAt:2}});
  await mut('matches:updateStatus',{adminSecret,id,status:'paused'});
  await approve(f,who,alt);await assert.rejects(reopen(f,who,0));await close(f,who,alt);
  await assert.rejects(mut('matches:resume',{adminSecret,id}));await reopen(f,who,0);
  const row=(await snapshot(f)).connections[0];assert.equal(row.match.status,'paused');assert.equal(row.match.finalHoldAt,undefined);
  if(row.flow){assert.equal(row.flow.requesterFinalApproval,'pending');assert.equal(row.flow.recipientFinalApproval,'pending');}
  else {assert.equal(row.match.maleMatchmakerApprovalAt,undefined);assert.equal(row.match.femaleMatchmakerApprovalAt,undefined);}
  await assert.rejects(approve(f,who));await mut('matches:resume',{adminSecret,id});
  if(mode==='female'){f.reviewToken=randomBytes(32).toString('hex');await mut('femaleInterestWorkflow:createReview',{adminSecret,interestId:c.interestId,reviewTokenHash:hash(f.reviewToken)});}
  await approve(f,who);await assert.rejects(mut('matches:updateStatus',{adminSecret,id,status:'contact_shared'}));await approve(f,1-who);await mut('matches:updateStatus',{adminSecret,id,status:'contact_shared'});
 });
 for(const who of [0,1])await check('linked consent/'+who+'/sibling projection retains exit and suppresses redundant final reminder',async()=>{
  const f=await seed('event'),c=f.connections[0];await mut('runtimeFixture:legacyMatch',{interestId:c.interestId});
  const sibling=await mut('runtimeFixture:legacySibling',{interestId:c.interestId,tokenHash:hash(f.reviewToken),linked:true});
  await approve(f,who);
  const rows=await query('femaleInterestWorkflow:getDashboard',{sessionHash:f.hashes[who]});
  const d=rows.find(x=>x.interestId===sibling.interestId);assert.equal(d.ownDecision,'approved');assert.equal(d.canCloseCommitment,true);
  assert.equal(await query('runtimeFixture:reminderEligible',{id:sibling.interestId,recipientId:f.ids[who]}),false);
  assert.equal(await query('runtimeFixture:reminderEligible',{id:f.connections[who===0?1:2].interestId,recipientId:f.ids[who]}),false);
  const before=await snapshot(f);await mut(who===0?'femaleInterestWorkflow:brotherFinal':'femaleInterestWorkflow:confirm',{sessionHash:f.hashes[who],interestId:sibling.interestId,...(who===0?{approved:true}:{confirmed:true}),confirmationAcknowledged:true});assert.deepEqual(await snapshot(f),before);
 });
 await check('private documented sister photo remains visible while brother pre-share access denied',async()=>{
  const f=await seed('female'),c=f.connections[0],state=(await snapshot(f)).connections[0];
  await mut('runtimeFixture:edit',{id:c.interestId,patch:{visibility:'internal_only',femaleWorkflow:{state:'private_documented'}}});
  const scope={interestId:c.interestId},photo=photoFor(scope);
  assert(await query('connectionPhotos:resolve',{adminSecret,sessionHash:f.hashes[1],...scope,photo}));
  await assert.rejects(query('connectionPhotos:resolve',{adminSecret,sessionHash:f.hashes[0],...scope,photo}));
 });
 await check('warning ribbon is labelled, keyboard cancellable, and zero mutation',async()=>{
   const f=await seed('event'),{context,page}=await pageFor(f,0,390);try{
   const before=await snapshot(f);await page.getByRole('button',{name:'Final Approval',exact:true}).first().click();
   const ribbon=page.getByRole('region',{name:'Before you give final approval',exact:true});await expect(ribbon).toBeFocused();
   await page.screenshot({path:path.join(evidence,'warning-ribbon-mobile.png'),fullPage:true});
   await page.keyboard.press('Escape');await expect(ribbon).toHaveCount(0);assert.deepEqual(await snapshot(f),before);
   }finally{await context.close();}
 });
 report.coveragePending=[];report.sourceDrift=[];for(const rel of ['convex','src']){const current=await hashes(path.join(root,rel));for(const [f,h] of Object.entries(current))if(report.sourceHashes[rel+'/'+f]!==h)report.sourceDrift.push(rel+'/'+f);}if(report.sourceDrift.length)report.coveragePending.push('Source changed since copied snapshot: rerun coordinated final package');
 report.status=report.checks.some(c=>c.status==='failed')?'failed':report.coveragePending.length?'incomplete':'passed';
}catch(e){report.status='blocked';report.error=String(e).replaceAll(adminKey||secret,'[redacted]');console.error(report.error);}
finally{if(browser)await browser.close();for(const p of children.reverse())if(p.exitCode===null){p.kill('SIGTERM');await Promise.race([once(p,'exit'),sleep(5000)]);if(p.exitCode===null)p.kill('SIGKILL');}if(tlsBridge)await new Promise(r=>tlsBridge.close(r));if(deny)await new Promise(r=>deny.close(r));report.finishedAt=new Date().toISOString();await fs.writeFile(path.join(evidence,'supplemental-report.json'),JSON.stringify(report,null,2));console.log('REPORT',path.join(evidence,'supplemental-report.json'));}
process.exitCode=report.status==='passed'?0:1;
