import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ConvexHttpClient} from 'convex/browser';
import {makeFunctionReference} from 'convex/server';
const evidence='~/.no-mistakes/evidence/01M8SS4VTQZFNEMJS2VEQ05498';
const client=new ConvexHttpClient('http://127.0.0.1:33210');
const operator=new ConvexHttpClient('http://127.0.0.1:33210');
operator.setAdminAuth(fs.readFileSync('.local-test/backend.env','utf8').split('CONVEX_SELF_HOSTED_ADMIN_KEY=')[1].trim());
const call=(name,args)=>client.mutation(makeFunctionReference(name),args);
const query=(name,args)=>client.query(makeFunctionReference(name),args);
const inspect=()=>operator.function('localGateProbe:snapshot',undefined,{});
const ids=await operator.function('localGateProbe:seed',undefined,{});
const secret='synthetic-pending-admin';
const base={adminSecret:secret,name:'Synthetic signup',age:98,gender:'female',maritalStatus:'single',education:'College',job:'Engineer',phone:'000',email:'signup@example.invalid'};
const report={surface:'Real Convex local backend on 127.0.0.1:33210 with synthetic records; no external delivery configuration',date:'2026-12-01 America/Chicago',checks:[]};
const beforeInvalid=await inspect();
for(const dateOfBirth of [undefined,'',' ',null,1990,'2000-02-30','2001-02-29','2000-1-01','2999-01-01','2008-12-02','1926-12-01']){
 await assert.rejects(call('registrations:create',{...base,...(dateOfBirth===undefined?{}:{dateOfBirth})}));
 assert.deepEqual(await inspect(),beforeInvalid);
 report.checks.push({name:'signup rejects DOB without persisted writes',input:dateOfBirth??'omitted',result:'pass'});
}
// Independent worked ages on December 1, 2026; supplied numeric age 98 must be ignored.
for(const [dateOfBirth,age] of [['2008-12-01',18],['1926-12-02',99],['2000-02-29',26]]){
 const id=await call('registrations:create',{...base,email:dateOfBirth+'@example.invalid',dateOfBirth});
 const snapshot=await inspect(),record=snapshot.registrations.find(r=>r._id===id);
 assert.equal(record.age,age);assert.equal(record.dateOfBirth,undefined);
 assert.deepEqual(snapshot.birthdays.find(r=>r.registrationId===id).dateOfBirth,dateOfBirth);
 const adminRecord=(await query('registrations:getAll',{adminSecret:secret})).find(r=>r._id===id);
 assert.equal(adminRecord.age,age);assert.equal(adminRecord.dateOfBirth,undefined);
 report.checks.push({name:'signup persists independently expected age and private birthday',dateOfBirth,expectedAge:age,storedAge:record.age,result:'pass'});
}
const legacyBefore=(await inspect()).registrations.find(r=>r._id===ids.legacy);
assert.equal(legacyBefore.age,30);
const url=await call('registrations:generateImageUploadUrl',{adminSecret:secret});
const upload=await fetch(url,{method:'POST',headers:{'Content-Type':'image/png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64')});
assert.equal(upload.ok,true);const {storageId}=await upload.json();
await call('photoUploads:record',{adminSecret:secret,profileToken:'synthetic-legacy-token',storageId});
const fields={education:'master',ethnicity:'Arab',imageStorageIds:[storageId],prayerCommitment:'always_five',hijabResponse:'yes',spouseRequirement1:'Kind',spouseRequirement2:'Patient',spouseRequirement3:'Practicing',shareableBio:'Synthetic biography',photoSharingPermission:'no'};
await call('registrations:updateProfile',{...fields,token:'synthetic-legacy-token'});
await call('applicantProfile:updateProfile',{...fields,sessionHash:'synthetic-legacy-session',education:'phd'});
const legacyAfter=(await inspect()).registrations.find(r=>r._id===ids.legacy);
assert.equal(legacyAfter.age,30);assert.equal(legacyAfter.education,'phd');assert.equal((await inspect()).birthdays.some(r=>r.registrationId===ids.legacy),false);
report.checks.push({name:'legacy owners edit via both interfaces without supplying DOB; numeric age preserved',result:'pass'});
const beforeReturn=await inspect();
for(const [key,id] of Object.entries(ids).filter(([key])=>/^(approved|rejected)-/.test(key))){
 const [previousStatus,noticeState]=key.split('-');
 const name=previousStatus==='approved'?'welcomes':'rejections';
 const before=await inspect(),record=before.registrations.find(r=>r._id===id),notice=before[name].find(r=>r.registrationId===id);
 await call(previousStatus==='approved'?'registrations:updateStatus':'registrations:revokeApproval',{id,adminSecret:secret,...(previousStatus==='approved'?{status:'pending'}:{})});
 const after=await inspect(),returned=after.registrations.find(r=>r._id===id),nextNotice=after[name].find(r=>r.registrationId===id);
 assert.deepEqual(returned,{...record,status:'pending'});
 if(noticeState==='accepted')assert.deepEqual(nextNotice,notice);
 else {assert.equal(nextNotice.state,noticeState==='pending'?'cancelled':'needs_reconciliation');assert.equal(nextNotice.attempts,notice.attempts);assert.deepEqual(nextNotice.payload,notice.payload);}
 assert.equal(after.audits.filter(a=>a.registrationId===id).length,1);
 assert.deepEqual(after.matches,before.matches);assert.deepEqual(after.shares,before.shares);
 assert.equal(after.welcomes.length,before.welcomes.length);
 await Promise.all([call('registrations:revokeApproval',{id,adminSecret:secret}),call('registrations:updateStatus',{id,status:'pending',adminSecret:secret})]);
 assert.deepEqual(await inspect(),after);
 report.checks.push({name:'return '+key+' via '+(previousStatus==='approved'?'updateStatus':'revokeApproval')+' preserves unrelated data, one audit and repeat no-op',noticeBefore:notice,noticeAfter:nextNotice,result:'pass'});
}
for(const [key,id] of Object.entries(ids).filter(([key])=>/^(archivedAt|securityRetiredAt)-/.test(key))){
 const before=await inspect();
 for(const method of ['registrations:revokeApproval','registrations:updateStatus'])await assert.rejects(call(method,{id,adminSecret:secret,...(method.endsWith('updateStatus')?{status:'pending'}:{})}));
 assert.deepEqual(await inspect(),before);report.checks.push({name:'both return entry points reject '+key+' without writes',result:'pass'});
}
for(const adminSecret of [undefined,'wrong'])for(const method of ['registrations:revokeApproval','registrations:updateStatus']){
 const before=await inspect();await assert.rejects(call(method,{id:ids['rejected-pending'],...(adminSecret?{adminSecret}:{}),...(method.endsWith('updateStatus')?{status:'pending'}:{})}));assert.deepEqual(await inspect(),before);
}
report.checks.push({name:'missing and incorrect admin credentials rejected by both entry points without writes',result:'pass'});
await call('registrations:updateStatus',{id:ids['rejected-pending'],status:'approved',adminSecret:secret});
assert.equal((await inspect()).registrations.find(r=>r._id===ids['rejected-pending']).status,'approved');
report.checks.push({name:'separate explicit approval still approves a returned profile',result:'pass'});
report.beforeReturn=beforeReturn;report.finalState=await inspect();
fs.writeFileSync(evidence+'/local-backend.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({surface:report.surface,checks:report.checks.map(({name,result})=>({name,result}))},null,2));
