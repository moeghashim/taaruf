import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { commitment, holdStatus } from "./finalCommitment";
async function setup() {
 const t = convexTest(schema, modules);
 const data = await t.run(async ctx => {
  const now=Date.now(), base={age:30,maritalStatus:"single",education:"College",job:"Test",phone:"555",status:"approved" as const,createdAt:now};
  const male=await ctx.db.insert("registrations",{...base,name:"M",gender:"male",email:"m@test.invalid"});
  const female=await ctx.db.insert("registrations",{...base,name:"F",gender:"female",email:"f@test.invalid"});
  const other=await ctx.db.insert("registrations",{...base,name:"O",gender:"female",email:"o@test.invalid"});
  const eventId=await ctx.db.insert("events",{title:"Test",eventCode:"hold",eventMonth:"2026-12",series:"test",location:"Test",startsAt:now,endsAt:now,status:"completed",maleCapacity:3,femaleCapacity:3,createdAt:now,updatedAt:now});
  async function pair(to: typeof female) {
   const id=await ctx.db.insert("interests",{fromRegistrationId:male,toRegistrationId:to,eventId,source:"admin_entered",status:"active",visibility:"admin_actionable",createdAt:now,updatedAt:now});
   const flow=await ctx.db.insert("interestFlows",{interestId:id,fromRegistrationId:male,toRegistrationId:to,flowStatus:"awaiting_final_approvals",recipientDecision:"accepted",requesterFinalApproval:"pending",recipientFinalApproval:"pending",photoDecision:"pending",bioVisibleAt:now,createdAt:now,updatedAt:now});
   return {id,flow};
  }
  for(const [id,hash] of [[male,"m"],[female,"f"],[other,"o"]] as const) await ctx.db.insert("applicantSessions",{registrationId:id,sessionHash:hash,expiresAt:now+86400000,createdAt:now});
  return {male,female,other,a:await pair(female),b:await pair(other)};
 });
 return {t,...data};
}
test("confirmation required; own final atomically reserves only actor and holds other cards",async()=>{
 const {t,male,female,a,b}=await setup();
 await expect(t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:a.id,approved:true})).rejects.toThrow("acknowledgement");
 expect(await t.run(ctx=>commitment(ctx,male))).toBeNull();
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:a.id,approved:true,confirmationAcknowledged:true});
 expect(await t.run(ctx=>commitment(ctx,male))).toMatchObject({interestId:a.id});
 expect(await t.run(ctx=>commitment(ctx,female))).toBeNull();
 expect(await t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(b.id))!))).toBe("held");
 await expect(t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"o",interestId:b.id,approved:true,confirmationAcknowledged:true})).rejects.toThrow();
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:a.id,approved:true});
 const dashboard=await t.query(api.applicantInterests.getDashboard,{sessionHash:"m"});
 expect(dashboard.outbound.find(r=>r.interestId===b.id)).toMatchObject({holdStatus:"held",counterparty:null,canFinalApprove:false});
 expect(dashboard.outbound.find(r=>r.interestId===a.id)).toMatchObject({canCloseCommitment:true});
});
test.each([false,true])("explicit close safe before/after second final (%s), no refund/promotion, explicit reopen",async(second)=>{
 const {t,male,a,b}=await setup();
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:a.id,approved:true,confirmationAcknowledged:true});
 if(second) await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"f",interestId:a.id,approved:true,confirmationAcknowledged:true});
 await expect(t.mutation(api.applicantInterests.closeConnection,{sessionHash:"m",interestId:a.id})).rejects.toThrow("reason");
 await t.mutation(api.applicantInterests.closeConnection,{sessionHash:"m",interestId:a.id,decisionNote:"Private reason"});
 expect(await t.run(ctx=>commitment(ctx,male))).toBeNull();
 expect((await t.run(ctx=>ctx.db.get(a.id)))?.slotReturnedAt).toBeUndefined();
 expect(await t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(b.id))!))).toBe("reopen_available");
 await expect(t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"f",interestId:a.id,approved:true,confirmationAcknowledged:true})).rejects.toThrow();
 await expect(t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:b.id,approved:true,confirmationAcknowledged:true})).rejects.toThrow();
 await t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash:"m",interestId:b.id});
 expect(await t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(b.id))!))).toBeNull();
 expect(await t.run(ctx=>ctx.db.get(b.flow))).toMatchObject({requesterFinalApproval:"pending",recipientFinalApproval:"pending"});
});

test("old direct token stays invalid after hold release and explicit reopen", async()=>{
 const {t,male,other,a,b}=await setup();
 await t.run(ctx=>ctx.db.insert("profileShares",{ownerRegistrationId:male,recipientRegistrationId:other,interestId:b.id,shareToken:"old-direct",includeImages:false,status:"shared",createdAt:Date.now()-1000,updatedAt:Date.now()-1000}));
 expect(await t.query(api.profileShares.getByShareToken,{shareToken:"old-direct"})).not.toBeNull();
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:a.id,approved:true,confirmationAcknowledged:true});
 expect(await t.query(api.profileShares.getByShareToken,{shareToken:"old-direct"})).toBeNull();
 await t.mutation(api.applicantInterests.closeConnection,{sessionHash:"m",interestId:a.id,decisionNote:"Private"});
 expect(await t.query(api.profileShares.getByShareToken,{shareToken:"old-direct"})).toBeNull();
 await t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash:"m",interestId:b.id});
 expect(await t.query(api.profileShares.getByShareToken,{shareToken:"old-direct"})).toBeNull();
});
test("competing own finals serialize; paused selected pair retains hold",async()=>{
 const {t,male,a,b}=await setup();
 const result=await Promise.allSettled([a,b].map(pair=>t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:pair.id,approved:true,confirmationAcknowledged:true})));
 expect(result.filter(x=>x.status==="fulfilled")).toHaveLength(1);
 const chosen=await t.run(ctx=>commitment(ctx,male));
 const pair=chosen?.interestId===a.id?a:b;
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:pair===a?"f":"o",interestId:pair.id,approved:true,confirmationAcknowledged:true});
 await t.run(async ctx=>{const row=(await ctx.db.get(pair.id))!;await ctx.db.patch(row.matchId!,{status:"paused"});});
 expect(await t.run(ctx=>commitment(ctx,male))).toMatchObject({interestId:pair.id});
 expect(await t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(pair===a?b.id:a.id))!))).toBe("held");
});
test("legacy approval flags neither reserve nor complete a new bilateral join",async()=>{
 const {t,male,a}=await setup();
 await t.run(ctx=>ctx.db.patch(a.flow,{recipientFinalApproval:"approved",recipientFinalApprovalAt:1}));
 expect(await t.run(ctx=>commitment(ctx,male))).toBeNull();
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"m",interestId:a.id,approved:true,confirmationAcknowledged:true});
 expect((await t.run(ctx=>ctx.db.get(a.id)))?.matchId).toBeUndefined();
 await expect(t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"f",interestId:a.id,approved:true})).rejects.toThrow("acknowledgement");
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"f",interestId:a.id,approved:true,confirmationAcknowledged:true});
 expect((await t.run(ctx=>ctx.db.get(a.id)))?.matchId).toBeDefined();
});

test.each(["m", "f"])("stale initial responses cannot bypass committed closure accounting (%s)", async owner => {
 const {t,male,a}=await setup();
 await t.run(async ctx=>{
  await ctx.db.patch(a.id,{source:"platform_submission",status:"new"});
  await ctx.db.patch(a.flow,{flowStatus:"awaiting_inbound_response",recipientDecision:"pending",bioVisibleAt:undefined});
  const row=(await ctx.db.get(a.id))!;
  await ctx.db.insert("eventInterestWithdrawals",{registrationId:male,eventId:row.eventId,count:1,updatedAt:Date.now()});
 });
 await t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"f",interestId:a.id,decision:"keep_open"});
 await t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"f",interestId:a.id,decision:"accept"});
 await t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:owner,interestId:a.id,approved:true,confirmationAcknowledged:true});
 const snapshot=()=>t.run(async ctx=>({interest:await ctx.db.get(a.id),flow:await ctx.db.get(a.flow),withdrawals:await ctx.db.query("eventInterestWithdrawals").collect(),events:await ctx.db.query("interestFlowEvents").collect(),notes:await ctx.db.query("privateDecisionNotes").collect()}));
 const before=await snapshot();
 for(const decision of ["keep_open","decline"] as const) await expect(t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"f",interestId:a.id,decision,decisionNote:"Stale initial decision"})).rejects.toThrow("Initial response");
 await t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"f",interestId:a.id,decision:"accept"});
 expect(await snapshot()).toEqual(before);
 await t.run(async ctx=>{
  await ctx.db.patch(a.id,{status:"deferred"});
  await ctx.db.patch(a.flow,{flowStatus:"kept_open",recipientDecision:"kept_open"});
 });
 const damaged=await snapshot();
 const sender=await t.query(api.applicantInterests.getDashboard,{sessionHash:"m"});
 const recipient=await t.query(api.applicantInterests.getDashboard,{sessionHash:"f"});
 expect(sender.outbound.find(r=>r.interestId===a.id)?.canWithdraw).toBe(false);
 expect(recipient.inbound.find(r=>r.interestId===a.id)?.canRespond).toBe(false);
 await expect(t.mutation(api.applicantInterests.withdrawOutbound,{sessionHash:"m",interestId:a.id})).rejects.toThrow("private reason");
 await expect(t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"f",interestId:a.id,decision:"keep_open"})).rejects.toThrow("Initial response");
 await expect(t.mutation(api.applicantInterests.closeConnection,{sessionHash:owner,interestId:a.id})).rejects.toThrow("reason");
 expect(await snapshot()).toEqual(damaged);
 await t.mutation(api.applicantInterests.closeConnection,{sessionHash:owner,interestId:a.id,decisionNote:"Admin-only exit reason"});
 const after=await snapshot();
 expect(after.interest).toMatchObject({status:"closed"});
 expect(after.interest?.slotReturnedAt).toBeUndefined();
 expect(after.withdrawals).toEqual(before.withdrawals);
 expect(after.notes).toContainEqual(expect.objectContaining({action:"close",note:"Admin-only exit reason"}));
 for(const sessionHash of ["m","f"]) {
  const dashboard=await t.query(api.applicantInterests.getDashboard,{sessionHash});
  expect(dashboard.history).toContainEqual(expect.objectContaining({interestId:a.id,ownDecision:"closed"}));
  expect(JSON.stringify(dashboard)).not.toContain("Admin-only exit reason");
 }
});
