import { beforeEach, afterEach } from "vitest";
// Manual page fixtures hold scheduled ticks; scheduler behavior has its own drained suite.
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
import {vi,test,expect} from "vitest";
vi.mock("./permanentDeletionReleaseGate",()=>({permanentDeletionReleaseBlockers:()=>[]}));
import {convexTest} from "convex-test";
import {makeFunctionReference} from "convex/server";
import schema from "./schema";
import {modules} from "./test.setup";
import type {Id} from "./_generated/dataModel";
const fn=(name:string)=>makeFunctionReference<"mutation">("permanentDeletion:"+name);
async function setup(){vi.stubEnv("ATTENDANCE_ADMIN_SECRET","test");const t=convexTest(schema,modules);const ids=await t.run(async ctx=>{
 await ctx.db.insert("settings",{key:"publicApplicantNumberHighWaterMark",value:"77"});
 const person={name:"Synthetic",email:"target@example.invalid",phone:"555",age:30,gender:"male" as const,maritalStatus:"single",education:"bachelor",job:"private",status:"pending" as const,createdAt:1};
 const target=await ctx.db.insert("registrations",{...person,publicApplicantNumber:77});const other=await ctx.db.insert("registrations",{...person,email:"other@example.invalid"});
 const event=await ctx.db.insert("events",{title:"Synthetic",eventCode:"synthetic",eventMonth:"2026-12",series:"synthetic",location:"synthetic",startsAt:1,endsAt:2,status:"completed",maleCapacity:1,femaleCapacity:1,createdAt:1,updatedAt:1});
 const interest=await ctx.db.insert("interests",{fromRegistrationId:target,toRegistrationId:other,eventId:event,source:"admin_entered",status:"active",visibility:"admin_actionable",createdAt:1,updatedAt:1});
 const match=await ctx.db.insert("matches",{maleRegistrationId:target,femaleRegistrationId:other,interestId:interest,interestType:"mutual_interest",status:"contact_shared",createdAt:1,updatedAt:1});
 await ctx.db.patch(interest,{matchId:match});
 const flow=await ctx.db.insert("interestFlows",{interestId:interest,fromRegistrationId:target,toRegistrationId:other,flowStatus:"contact_shared",recipientDecision:"accepted",requesterFinalApproval:"approved",recipientFinalApproval:"approved",photoDecision:"approved",photosVisibleAt:1,contactSharedAt:1,createdAt:1,updatedAt:1});
 const share=await ctx.db.insert("profileShares",{ownerRegistrationId:target,recipientRegistrationId:other,includeImages:true,status:"shared",shareToken:"secret",matchId:match,createdAt:1,updatedAt:1});
 return {target,other,interest,match,flow,share};});return {t,...ids};}
async function until(t:ReturnType<typeof convexTest>,jobId:Id<"deletionJobs">,phase:string){await t.finishAllScheduledFunctions(()=>vi.runAllTimers());expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe(phase);}
test("public admin controller closes structured history and erases authored private notes",async()=>{
 const s=await setup();const {t,target,other}=s;const before=await t.run(ctx=>ctx.db.get(other));
 await t.run(ctx=>ctx.db.insert("privateDecisionNotes",{authorRegistrationId:target,fromRegistrationId:target,toRegistrationId:other,interestId:s.interest,action:"decline",stage:"bio",note:"private",createdAt:1}));
 await expect(t.mutation(fn("begin"),{adminSecret:"bad",id:target,confirmation:"DELETE 77"})).rejects.toThrow("Unauthorized");
 const jobId=await t.mutation(fn("begin"),{adminSecret:"test",id:target,confirmation:"DELETE 77"}) as Id<"deletionJobs">;
 await until(t,jobId,"ready");const status=await t.query(makeFunctionReference<"query">("permanentDeletion:status"),{adminSecret:"test",jobId});
 expect(JSON.stringify(status)).not.toContain("@example");
 await expect(t.mutation(fn("execute"),{adminSecret:"test",jobId,fingerprint:status.fingerprint,confirmation:"bad"})).rejects.toThrow("confirmation");
 await t.mutation(fn("execute"),{adminSecret:"test",jobId,fingerprint:status.fingerprint,confirmation:"DELETE 77"});
 await expect(t.mutation(fn("cancel"),{adminSecret:"test",jobId})).rejects.toThrow("cannot be cancelled");
 await until(t,jobId,"done");expect(await t.run(ctx=>ctx.db.get(other))).toEqual(before);
 expect(await t.run(ctx=>ctx.db.get(s.match))).toMatchObject({status:"closed"});expect(await t.run(ctx=>ctx.db.get(s.interest))).toMatchObject({status:"closed"});
 expect(await t.run(ctx=>ctx.db.get(s.flow))).toMatchObject({flowStatus:"closed"});expect(await t.run(ctx=>ctx.db.get(s.share))).toBeNull();expect(await t.run(ctx=>ctx.db.query("privateDecisionNotes").first())).toBeNull();
});
for(const kind of ["counterpart","indirect","mixed"])test("actionable blocker "+kind,async()=>{
 const s=await setup();await s.t.run(async ctx=>{if(kind==="counterpart")await ctx.db.insert("privateDecisionNotes",{authorRegistrationId:s.other,fromRegistrationId:s.target,toRegistrationId:s.other,note:"mixed",action:"decline",stage:"bio",createdAt:1});if(kind==="indirect")await ctx.db.insert("settings",{key:"opaque",value:s.match});if(kind==="mixed")await ctx.db.patch(s.interest,{notes:"mixed private text"});});
 const jobId=await s.t.mutation(fn("begin"),{adminSecret:"test",id:s.target,confirmation:"DELETE 77"}) as Id<"deletionJobs">;await until(s.t,jobId,"blocked");expect(await s.t.run(ctx=>ctx.db.get(s.target))).not.toBeNull();
 await s.t.mutation(fn("cancel"),{adminSecret:"test",jobId});expect((await s.t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe(jobId);await until(s.t,jobId,"cancelled");expect(await s.t.run(ctx=>ctx.db.query("deletionKeys").first())).toBeNull();
});

for(const scope of ["target","other","legacy"])test("provider reservation scope "+scope,async()=>{
 const s=await setup();await s.t.run(ctx=>ctx.db.insert("outboundExecutions",{key:"opaque-digest",family:"synthetic",createdAt:1,state:"unresolved",...(scope==="legacy"?{}:{registrationIds:[scope==="target"?s.target:s.other]})}));
 const jobId=await s.t.mutation(fn("begin"),{adminSecret:"test",id:s.target,confirmation:"DELETE 77"}) as Id<"deletionJobs">;await until(s.t,jobId,scope==="other"?"ready":"blocked");
});

test("legacy prepared storage copy blocks globally before destructive writes",async()=>{
 const s=await setup();
 await s.t.run(ctx=>ctx.db.insert("profileContentCopyAudits",{operationKey:"unrelated-legacy-copy",request:"synthetic",sourceId:s.other,targetId:s.other,beforeTarget:"{}",sourceFingerprint:"synthetic",expectedFingerprint:"synthetic",sourceNumber:88,targetNumber:89,copiedStorageIds:[],changedFields:[],state:"prepared",createdAt:1}));
 const jobId=await s.t.mutation(fn("begin"),{adminSecret:"test",id:s.target,confirmation:"DELETE 77"}) as Id<"deletionJobs">;
 await until(s.t,jobId,"blocked");
 expect((await s.t.run(ctx=>ctx.db.get(jobId)))?.blocker).toContain("prepared storage copy");
 expect(await s.t.run(ctx=>ctx.db.get(s.target))).not.toBeNull();
 expect((await s.t.run(ctx=>ctx.db.get(jobId)))?.applied).toBe(0);
});
