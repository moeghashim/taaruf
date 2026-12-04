import assert from 'node:assert/strict';
import {ConvexHttpClient} from 'convex/browser';
const c=new ConvexHttpClient('http://127.0.0.1:38114');
const m=(n,a={})=>c.mutation(n,a),q=(n,a={})=>c.query(n,a);
const adminSecret='selected-synthetic', [a,b,d]=await m('syntheticHarness:seed');
const patch=(id,p)=>m('syntheticHarness:patch',{table:'ignored',id,patch:p});
const clear=(id,field)=>m('syntheticHarness:clearField',{id,field});
const read=(sessionHash='a')=>m('events:getApplicantEventsFresh',{sessionHash});
const ids=r=>r.bannerCandidates.map(e=>e._id);
const log=(name,data)=>console.log(JSON.stringify({name,...data}));
const now=Date.now();
async function create(title,extra={}) {return (await m('events:create',{adminSecret,title,eventCode:title.toLowerCase().replaceAll(' ','-'),eventMonth:'2027-01',location:'Synthetic venue',startsAt:now+86400000,endsAt:now+90000000,status:'scheduled',...extra})).eventId;}
const privateId=await create('Private gathering',{visibility:'selected',selectedApplicantIds:[a]});
const publicId=await create('Public gathering');
assert.deepEqual(new Set(ids(await read())),new Set([privateId,publicId]));assert.deepEqual(ids(await read('b')),[publicId]);assert.equal((await read()).bannerApplicantId,a);assert.equal((await read('b')).bannerApplicantId,b);
await assert.rejects(read('nonexistent'),/Unauthorized/);
log('server authorized private and public notices scoped to own session',{a:await read(),b:await read('b')});
for(const p of [{startsAt:now-1},{status:'cancelled'},{registrationOpensAt:now+999999},{registrationClosesAt:now-1}]) {await patch(privateId,p);assert(!ids(await read()).includes(privateId));log('event suppression',{patch:p,candidates:ids(await read())});await patch(privateId,{startsAt:now+86400000,status:'scheduled'});await clear(privateId,'registrationOpensAt');await clear(privateId,'registrationClosesAt');}
for(const p of [{status:'rejected'},{backgroundCheck:'failed'},{profileCompletionStatus:'in_progress'},{archivedAt:1}]) {await patch(a,p);assert.deepEqual(ids(await read()),[]);log('ineligible applicant suppression',{patch:p,candidates:ids(await read())});await patch(a,{status:'approved',profileCompletionStatus:'completed'});await clear(a,'backgroundCheck');await clear(a,'archivedAt');}
const before=await q('syntheticHarness:state');
const args={adminSecret,eventId:privateId,visibility:'selected',selectedApplicantIds:[a,b],expectedVisibility:'selected',expectedSelectedApplicantIds:[a]};
await assert.rejects(m('events:confirmAudience',{...args,adminSecret:'wrong'}),/Unauthorized/);
const race=await Promise.allSettled([m('events:confirmAudience',args),new ConvexHttpClient('http://127.0.0.1:38114').mutation('events:confirmAudience',{...args,selectedApplicantIds:[a,d]})]);
assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.match(String(race.find(r=>r.status==='rejected').reason),/Audience changed/);
const after=await q('syntheticHarness:state');assert.deepEqual(after,before);
const detail=await q('events:getDetail',{adminSecret,eventId:privateId});assert.equal(detail.selectedApplicantIds.length,2);assert(detail.selectedApplicantIds.includes(a));
await assert.rejects(m('events:confirmAudience',{...args,selectedApplicantIds:[]}),/Audience changed/);
log('atomic concurrent confirmation winner and no side effects',{race:race.map(r=>r.status==='fulfilled'?{status:r.status,value:r.value}:{status:r.status,error:String(r.reason)}),before,after,audience:detail.selectedApplicantIds});
// Generic update compatibility and sender exclusions.
await m('events:update',{adminSecret,eventId:privateId,selectedApplicantIds:[a,b]});assert((await q('events:getDetail',{adminSecret,eventId:privateId})).selectedApplicantIds.includes(b));
await patch(publicId,{legacyNamedSendExposed:true});
await assert.rejects(m('events:confirmAudience',{adminSecret,eventId:publicId,visibility:'selected',selectedApplicantIds:[a],expectedVisibility:'default',expectedSelectedApplicantIds:[]}),/legacy public email exposure/);
await m('syntheticHarness:insert',{table:'eventSensitiveSends',data:{eventId:privateId,registrationId:b,key:'synthetic-guard',token:'synthetic',armedAt:now,state:'sending'}});
await assert.rejects(m('events:confirmAudience',{adminSecret,eventId:privateId,visibility:'selected',selectedApplicantIds:[a],expectedVisibility:'selected',expectedSelectedApplicantIds:[a,b]}),/unresolved sensitive email/);
log('generic update compatible and legacy/in-flight sender guards preserved',{audience:(await q('events:getDetail',{adminSecret,eventId:privateId})).selectedApplicantIds,legacyAudience:(await q('events:getDetail',{adminSecret,eventId:publicId})).visibility});
await assert.rejects(m('events:registerForEvent',{sessionHash:'c',eventId:privateId}),/Event not found/);
const joined=await m('events:registerForEvent',{sessionHash:'a',eventId:privateId});
for(const registrationStatus of ['pending','approved','waitlisted','withdrawn','rejected']) {await patch(joined.eventRegistrationId,{registrationStatus});assert(!ids(await read()).includes(privateId));log('every enrollment status suppresses notice',{registrationStatus,candidates:ids(await read())});}
const fullId=await create('Full gathering',{maleCapacity:1});await m('events:registerForEvent',{sessionHash:'c',eventId:fullId});assert(ids(await read('b')).includes(fullId));const waitlist=await m('events:registerForEvent',{sessionHash:'b',eventId:fullId});assert.equal(waitlist.registrationStatus,'waitlisted');assert(!ids(await read('b')).includes(fullId));
log('full event notice allows waitlisting and removes immediately',{result:waitlist,candidates:ids(await read('b'))});
console.log('ALL LOCAL PRODUCT SCENARIOS PASSED');
