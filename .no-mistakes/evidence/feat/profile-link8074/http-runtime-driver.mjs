import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium } from '@playwright/test';
import { gpsJpeg } from '../src/lib/profile-link-image.fixture.ts';
const evidence='~/.no-mistakes/evidence/01M8ZK39W7TPAHCD2VEW2TA6E4';
const base='http://localhost:38174';
const raw='b'.repeat(64),hash=crypto.createHash('sha256').update(raw).digest('hex');
const cookie=crypto.createHash('sha256').update('synthetictaaruf-admin-salt').digest('hex');
const original=await gpsJpeg();assert.ok((await sharp(original).metadata()).exif);
const calls=[],checks=[];let mode='active',readCalls=0;
const server=http.createServer(async(req,res)=>{
 if(req.url==='/api/storage/synthetic'){res.writeHead(200,{'content-type':'image/jpeg','cache-control':'public','etag':'private-data'});return res.end(original);}
 let text='';for await(const b of req)text+=b;
 const call=JSON.parse(text);calls.push(call);const args=call.args[0];let value=null;
 assert.equal(args.adminSecret,'synthetic');
 if(call.path==='profileLinksV2:read'){
  assert.equal(args.tokenHash,hash);readCalls++;
  const expiresAt=mode==='expired'?Date.now()-1:Date.now()+86400000;
  if(mode==='denied'||(mode==='withdrawDuringIO'&&readCalls===2))value=null;
  else value=args.imageIndex===undefined?{expiresAt,profile:{name:'Synthetic <Person>',bio:'<script>window.leaked=true</script>',career:'Engineer & teacher',lookingFor:['Kind','Patient'],age:35,email:'private@example.invalid'},photoCount:1}:{expiresAt,mediaUrl:'http://127.0.0.1:38175/api/storage/synthetic',imageIndex:0};
 } else if(call.path==='profileLinksV2:preview')value=args.imageIndex===undefined?{profile:{bio:'Synthetic bio'},photoCount:1}:{mediaUrl:'http://127.0.0.1:38175/api/storage/synthetic'};
 else if(call.path==='profileLinksV2:issue')value={id:'synthetic-grant',expiresAt:Date.now()+86400000};
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({status:'success',value}));
});
await new Promise(resolve=>server.listen(38175,'127.0.0.1',resolve));let browser;
const note=(name,detail)=>checks.push({name,...detail});
const headers={origin:base,cookie:`admin_token=${cookie}`,'content-type':'application/json'};
const post=(body,h=headers)=>fetch(base+'/api/admin/profile-links',{method:'POST',headers:h,body:JSON.stringify(body)});
try {
 browser=await chromium.launch({channel:'chrome',headless:true});
 // Exercise the actual Next recipient HTTP route and its actual image sanitizer.
 for(const width of [390,1440]){
  mode='active';const page=await browser.newPage({viewport:{width,height:1000}});
  const response=await page.goto(base+'/profile-link/'+raw);assert.equal(response.status(),200);
  await page.getByAltText('Profile photo 1').waitFor();await page.waitForFunction(()=>document.querySelector('img').naturalWidth===3);
  assert.equal(await page.locator('script').count(),0);assert.equal(await page.evaluate(()=>window.leaked),undefined);
  assert.ok((await page.locator('main').innerText()).includes('<script>window.leaked=true</script>'));
  assert.ok(!(await page.locator('main').innerText()).includes('private@example.invalid'));
  assert.ok(!(await page.content()).includes('/api/storage/'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:evidence+`/recipient-${width}.png`,fullPage:true});
  note(`Rendered recipient at ${width}px`,{status:response.status(),headers:response.headers(),escapedScript:true,privateFieldsOmitted:true,storageUrlOmitted:true});
  await page.close();
 }
 mode='active';readCalls=0;const image=await fetch(base+'/profile-link/'+raw+'/media/0');assert.equal(image.status,200);
 const png=Buffer.from(await image.arrayBuffer());const meta=await sharp(png).metadata();assert.equal(meta.format,'png');assert.equal(meta.width,3);assert.equal(meta.height,2);assert.equal(meta.exif,undefined);assert.equal(meta.xmp,undefined);assert.equal(meta.icc,undefined);assert.equal(image.headers.get('etag'),null);assert.equal(image.headers.get('location'),null);assert.equal(readCalls,2);
 await fs.writeFile(evidence+'/sanitized-recipient.png',png);
 note('GPS JPEG delivered as metadata-free PNG',{inputGpsExif:true,output:{format:meta.format,width:meta.width,height:meta.height,exif:false,xmp:false,icc:false},authorizationReads:readCalls,headers:Object.fromEntries(image.headers)});
 for(const state of ['denied','expired','withdrawDuringIO']){
  mode=state;readCalls=0;const r=await fetch(base+'/profile-link/'+raw+'/media/0');assert.equal(r.status,404);assert.equal((await r.arrayBuffer()).byteLength,0);note(`Media guard with intercepted backend state ${state}`,{status:r.status,authorizationReads:readCalls});
  if(state!=='withdrawDuringIO'){const r=await fetch(base+'/profile-link/'+raw);assert.equal(r.status,404);assert.ok((await r.text()).includes('This profile is unavailable'));note(`Recipient guard ${state}`,{status:r.status});}
 }
 const prior=calls.length;
 for(const [token,index] of [['invalid','0'],[raw,'-1'],[raw,'10000']]){const r=await fetch(`${base}/profile-link/${token}/media/${index}`);assert.equal(r.status,404);}
 assert.equal(calls.length,prior);note('Malformed token and media indices rejected before backend',{backendCalls:0,status:404});
 for(const action of ['search','preview','previewPhoto','issue','list','revoke']){
  const n=calls.length;assert.equal((await post({action},{origin:base,'content-type':'application/json'})).status,401);
  assert.equal((await post({action},{...headers,origin:'https://foreign.invalid'})).status,403);assert.equal(calls.length,n);
 }
 note('Every admin HTTP action rejects missing session and foreign origin',{actions:['search','preview','previewPhoto','issue','list','revoke'],unauthenticated:401,foreignOrigin:403,backendCalls:0});
 mode='active';const preview=await post({action:'previewPhoto',ownerRegistrationId:'synthetic',fields:['photos'],imageIndex:0});assert.equal(preview.status,200);const previewMeta=await sharp(Buffer.from(await preview.arrayBuffer())).metadata();assert.equal(previewMeta.exif,undefined);assert.equal(previewMeta.format,'png');note('Authenticated photo preview uses real sanitizer',{status:200,format:previewMeta.format,exif:false,headers:Object.fromEntries(preview.headers)});
 const issued=[];
 for(let i=0;i<2;i++){
  const r=await post({action:'issue',ownerRegistrationId:'synthetic',fields:['bio'],days:1,ownerConsentConfirmed:true,photoConsentConfirmed:false,consentStatement:'Synthetic explicit permission'});assert.equal(r.status,200);issued.push((await r.json()).url);
 }
 assert.notEqual(issued[0],issued[1]);for(const url of issued)assert.match(url,new RegExp('^'+base+'/profile-link/[a-f0-9]{64}$'));
 const issueCalls=calls.filter(c=>c.path==='profileLinksV2:issue');for(let i=0;i<2;i++){const token=issued[i].split('/').pop();assert.equal(issueCalls[i].args[0].tokenHash,crypto.createHash('sha256').update(token).digest('hex'));}
 note('Explicit Generate HTTP requests mint distinct random URLs and forward hashes',{distinctTokens:true,tokenBytes:32,backendReceivesHashOnly:true});
 await fs.writeFile(evidence+'/http-runtime.json',JSON.stringify({surface:'Real localhost Next app; synthetic intercepted Convex HTTP boundary, not a running Convex backend',checks},null,2));
 console.log(JSON.stringify({checks,success:true},null,2));
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
