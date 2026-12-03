import { beforeEach, afterEach } from "vitest";
// Manual page fixtures hold scheduled ticks; scheduler behavior has its own drained suite.
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
// Independent synthetic review. Never a production release authorization.
import { vi, test, expect } from 'vitest';
vi.mock('./permanentDeletionReleaseGate',()=>({permanentDeletionReleaseBlockers:()=>[]}));
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import { modules } from './test.setup';
import type { Id } from './_generated/dataModel';
const fn=(name:string)=>makeFunctionReference<'mutation'>(name);
const person=(email:string,n:number)=>({name:'Synthetic',email,phone:'555',age:30,gender:'male' as const,maritalStatus:'single',education:'bachelor',job:'test',status:'pending' as const,createdAt:1,publicApplicantNumber:n});
async function setup(){const t=convexTest(schema,modules);const [target,other]=await t.run(async ctx=>{await ctx.db.insert('settings',{key:'publicApplicantNumberHighWaterMark',value:'78'});return [await ctx.db.insert('registrations',person('target@example.invalid',77)),await ctx.db.insert('registrations',person('other@example.invalid',78))];});return {t,target,other};}
async function drive(t:ReturnType<typeof convexTest>,jobId:Id<'deletionJobs'>,wanted:string){for(let n=0;n<2000;n++){const phase=await t.mutation(fn('deletionExecutor:step'),{jobId});if(phase===wanted)return;if(phase==='blocked')throw Error(JSON.stringify(await t.run(ctx=>ctx.db.get(jobId))));}throw Error('driver exhausted');}
async function erase(t:ReturnType<typeof convexTest>,target:Id<'registrations'>){const jobId=await t.mutation(fn('deletionExecutor:begin'),{id:target,confirmation:'DELETE 77'}) as Id<'deletionJobs'>;await drive(t,jobId,'ready');const job=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(fn('deletionExecutor:execute'),{jobId,fingerprint:job!.fingerprint});await drive(t,jobId,'done');return jobId;}
test('independent: supported singleton erased; unrelated scoped send and webhook remain functional',async()=>{
 const {t,target,other}=await setup();await t.run(ctx=>ctx.db.patch(other,{stripeSessionId:'other-session'}));await erase(t,target);
 expect(await t.run(ctx=>ctx.db.get(target))).toBeNull();expect(await t.run(ctx=>ctx.db.get(other))).not.toBeNull();
 await t.mutation(fn('providerSendFence:reserveInternal'),{key:'other-send',family:'synthetic',registrationIds:[other],payloadHash:'a'.repeat(64),replaySafe:true});
 await expect(t.mutation(fn('providerSendFence:reserveInternal'),{key:'stale-target',family:'synthetic',registrationIds:[target]})).rejects.toThrow();
 vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic');try{await t.mutation(fn('registrations:updatePaymentStatus'),{adminSecret:'synthetic',stripeSessionId:'other-session',webhookEventId:'other-event',paymentStatus:'paid',amountPaid:1000});}finally{vi.unstubAllEnvs();}
 expect((await t.run(ctx=>ctx.db.get(other)))?.paymentStatus).toBe('paid');
 expect(await t.run(ctx=>ctx.db.query('deletionKeys').collect())).toEqual([]);
 expect(await t.run(ctx=>ctx.db.query('deletionManifest').collect())).toEqual([]);
});
test('independent: post-erasure supported store remains functional, reusable URLs remain retired',async()=>{
 const {t,target}=await setup();await erase(t,target);vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic');try{
 const storageId=await t.action(makeFunctionReference<'action'>('photoUploads:store'),{adminSecret:'synthetic',signupCapabilityHash:'a'.repeat(64),bytes:new Uint8Array([255,216,255,1]).buffer,contentType:'image/jpeg'});
 expect(await t.run(async ctx=>(await ctx.storage.get(storageId))!==null)).toBe(true);
 expect(await t.run(ctx=>ctx.db.query('photoUploads').first())).toMatchObject({storageId,signupCapabilityHash:'a'.repeat(64)});
 expect(await t.run(ctx=>ctx.db.query('outboundExecutions').collect())).toEqual([]);
 await expect(t.mutation(fn('registrations:generateImageUploadUrl'),{adminSecret:'synthetic'})).rejects.toThrow('Direct upload URLs retired');
 }finally{vi.unstubAllEnvs();}
});
test('independent: unresolved server store prevents destructive erasure',async()=>{
 const {t,target}=await setup();
 await t.mutation(fn('photoUploads:prepareStore'),{signupCapabilityHash:'b'.repeat(64)});
 const jobId=await t.mutation(fn('deletionExecutor:begin'),{id:target,confirmation:'DELETE 77'}) as Id<'deletionJobs'>;
 for(let n=0;n<2000;n++){if(await t.mutation(fn('deletionExecutor:step'),{jobId})==='blocked')break;}
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe('blocked');
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.applied).toBe(0);
 expect(await t.run(ctx=>ctx.db.get(target))).not.toBeNull();
});
test('independent: shared email alias is rejected before any destructive write',async()=>{
 const {t,target,other}=await setup();await t.run(ctx=>ctx.db.patch(other,{email:'target@example.invalid'}));const jobId=await t.mutation(fn('deletionExecutor:begin'),{id:target,confirmation:'DELETE 77'}) as Id<'deletionJobs'>;
 for(let n=0;n<2000;n++){if(await t.mutation(fn('deletionExecutor:step'),{jobId})==='blocked')break;}
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe('blocked');expect(await t.run(ctx=>ctx.db.get(target))).not.toBeNull();expect(await t.run(ctx=>ctx.db.get(other))).not.toBeNull();
});

test('independent: integrated typed relationship closure retains counterpart document exactly',async()=>{
 const {t,target,other}=await setup();const before=await t.run(ctx=>ctx.db.get(other));
 const ids=await t.run(async ctx=>{
 const eventId=await ctx.db.insert('events',{title:'Synthetic',eventCode:'synthetic',eventMonth:'2026-12',series:'synthetic',location:'synthetic',startsAt:1,endsAt:2,status:'completed',maleCapacity:1,femaleCapacity:1,createdAt:1,updatedAt:1});
 const interest=await ctx.db.insert('interests',{fromRegistrationId:target,toRegistrationId:other,eventId,source:'admin_entered',status:'active',visibility:'admin_actionable',createdAt:1,updatedAt:1,femaleWorkflow:{state:'contacts_released',reviewTokenHash:'secret'}});
 const match=await ctx.db.insert('matches',{maleRegistrationId:target,femaleRegistrationId:other,interestId:interest,interestType:'mutual_interest',status:'contact_shared',contactGate:'contacts_released',adminReleasedAt:1,femaleFollowup:{authorRegistrationId:other,status:'contact_made',updatedAt:1},createdAt:1,updatedAt:1});
 const flow=await ctx.db.insert('interestFlows',{interestId:interest,fromRegistrationId:target,toRegistrationId:other,flowStatus:'contact_shared',recipientDecision:'accepted',requesterFinalApproval:'approved',recipientFinalApproval:'approved',photoDecision:'approved',photosVisibleAt:1,contactSharedAt:1,createdAt:1,updatedAt:1});
 const share=await ctx.db.insert('profileShares',{ownerRegistrationId:target,recipientRegistrationId:other,includeImages:true,status:'shared',shareToken:'secret',matchId:match,createdAt:1,updatedAt:1});return {interest,match,flow,share};});
 await erase(t,target);expect(await t.run(ctx=>ctx.db.get(other))).toEqual(before);
 expect(await t.run(ctx=>ctx.db.get(ids.share))).toBeNull();
 expect(await t.run(ctx=>ctx.db.get(ids.interest))).toMatchObject({status:'closed'});
 expect((await t.run(ctx=>ctx.db.get(ids.interest)))?.femaleWorkflow).toBeUndefined();
 expect(await t.run(ctx=>ctx.db.get(ids.match))).toMatchObject({status:'closed',femaleFollowup:{authorRegistrationId:other,status:'contact_made',updatedAt:1}});
 expect((await t.run(ctx=>ctx.db.get(ids.flow)))?.photosVisibleAt).toBeUndefined();
});

test('independent: schema field additions during inventory must invalidate review',async()=>{
 const {t,target}=await setup();const jobId=await t.mutation(fn('deletionExecutor:begin'),{id:target,confirmation:'DELETE 77'});
 const validator=schema.tables.settings.validator;
 const {v}=await import('convex/values');
 const fields=validator.fields as unknown as Record<string,unknown>;
 fields.unreviewedPersonalSnapshot=v.optional(v.string());
 try{await expect(t.mutation(fn('deletionExecutor:step'),{jobId})).rejects.toThrow(/Schema|review/i);}finally{delete fields.unreviewedPersonalSnapshot;}
});


test('independent: erasure retires both numbers and new applicant creation stays functional',async()=>{
 const {t,target}=await setup();
 await t.run(async ctx=>{await ctx.db.patch(target,{applicantNumber:900});await ctx.db.insert('settings',{key:'applicantNumberHighWaterMark',value:'900'});});
 await erase(t,target);vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic');try{
 const id=await t.mutation(fn('registrations:create'),{adminSecret:'synthetic',name:'New',email:'new@example.invalid',phone:'5551112222',age:30,gender:'male',maritalStatus:'single',education:'College',job:'test'});
 const row=await t.run(ctx=>ctx.db.get(id));expect(row).toMatchObject({publicApplicantNumber:79,applicantNumber:901});
 }finally{vi.unstubAllEnvs();}
});

for(const author of ['target','counterpart'] as const)test('independent: private notes ownership '+author,async()=>{
 const {t,target,other}=await setup();const before=await t.run(ctx=>ctx.db.get(other));
 const note=await t.run(ctx=>ctx.db.insert('privateDecisionNotes',{authorRegistrationId:author==='target'?target:other,fromRegistrationId:target,toRegistrationId:other,action:'decline',stage:'bio',note:'Synthetic private applicant decision',createdAt:1}));
 if(author==='target') {await erase(t,target);expect(await t.run(ctx=>ctx.db.get(note))).toBeNull();}
 else {const jobId=await t.mutation(fn('deletionExecutor:begin'),{id:target,confirmation:'DELETE 77'}) as Id<'deletionJobs'>;await drive(t,jobId,'blocked');expect(await t.run(ctx=>ctx.db.get(jobId))).toMatchObject({applied:0});expect(await t.run(ctx=>ctx.db.get(note))).not.toBeNull();expect(await t.run(ctx=>ctx.db.get(target))).not.toBeNull();}
 expect(await t.run(ctx=>ctx.db.get(other))).toEqual(before);
});

test('independent: historical new-email alias on late key page blocks hidden shared data',async()=>{
 const {t,target}=await setup();await t.run(async ctx=>{
 for(let n=0;n<70;n++)await ctx.db.insert('adminEmailChangeAudits',{registrationId:target,oldEmail:'old'+n+'@example.invalid',newEmail:'new'+n+'@example.invalid',actor:'authenticated_shared_admin',reason:'synthetic',createdAt:1});
 await ctx.db.insert('settings',{key:'opaque-snapshot',value:'NEW69@EXAMPLE.INVALID'});
 });const jobId=await t.mutation(fn('deletionExecutor:begin'),{id:target,confirmation:'DELETE 77'}) as Id<'deletionJobs'>;
 await drive(t,jobId,'blocked');expect(await t.run(ctx=>ctx.db.get(jobId))).toMatchObject({applied:0});expect(await t.run(ctx=>ctx.db.get(target))).not.toBeNull();
});
