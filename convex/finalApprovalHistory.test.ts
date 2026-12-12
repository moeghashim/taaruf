import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

async function fixture(mode:"ordinary"|"female"|"alias",held=true){
 const t=convexTest(schema,modules);
 const data=await t.run(async ctx=>{
  const now=Date.now(),base={age:30,maritalStatus:"single",education:"College",job:"Test",phone:"555",status:"approved" as const,createdAt:now};
  const male=await ctx.db.insert("registrations",{...base,name:"Male",gender:"male",email:"male@history.invalid"});
  const female=await ctx.db.insert("registrations",{...base,name:"Female",gender:"female",email:"female@history.invalid"});
  for(const [registrationId,sessionHash] of [[male,"m"],[female,"f"]] as const)await ctx.db.insert("applicantSessions",{registrationId,sessionHash,createdAt:now,expiresAt:now+86400000});
  const eventId=await ctx.db.insert("events",{title:"Test",eventCode:"manual-admin",eventMonth:"2026-12",series:"test",location:"Test",status:"completed",startsAt:now,endsAt:now,maleCapacity:2,femaleCapacity:2,createdAt:now,updatedAt:now});
  const isFemale=mode!=="ordinary",fromRegistrationId=isFemale?female:male,toRegistrationId=isFemale?male:female;
  const id=await ctx.db.insert("interests",{fromRegistrationId,toRegistrationId,eventId,source:"admin_entered",visibility:"admin_actionable",status:"active",...(held?{finalHoldAt:now}:{}),...(isFemale?{femaleWorkflow:{state:"awaiting_sister_confirmation" as const,brotherAcceptedAt:now,sisterConfirmedAt:5,reviewTokenHash:"a".repeat(64),reviewExpiresAt:now+86400000}}:{}),createdAt:now,updatedAt:now});
  const flow=await ctx.db.insert("interestFlows",{interestId:id,fromRegistrationId,toRegistrationId,flowStatus:"awaiting_final_approvals",recipientDecision:"accepted",requesterFinalApproval:"approved",recipientFinalApproval:"approved",requesterFinalApprovalAt:1,recipientFinalApprovalAt:2,requesterExplicitFinalAt:3,recipientExplicitFinalAt:4,photoDecision:"pending",bioVisibleAt:now,createdAt:now,updatedAt:now});
  const rows=[{id,flow,previous:{requesterFinalApprovalAt:1,recipientFinalApprovalAt:2,requesterExplicitFinalAt:3,recipientExplicitFinalAt:4,...(isFemale?{sisterConfirmedAt:5}:{})}}];
  if(mode==="alias"){
   const alias=await ctx.db.insert("interests",{fromRegistrationId:male,toRegistrationId:female,eventId,source:"platform_submission",visibility:"admin_actionable",status:"active",canonicalInterestId:id,finalHoldAt:now,createdAt:now,updatedAt:now});
   const aliasFlow=await ctx.db.insert("interestFlows",{interestId:alias,fromRegistrationId:male,toRegistrationId:female,flowStatus:"awaiting_final_approvals",recipientDecision:"accepted",requesterFinalApproval:"approved",recipientFinalApproval:"approved",requesterFinalApprovalAt:11,recipientFinalApprovalAt:12,requesterExplicitFinalAt:13,recipientExplicitFinalAt:14,photoDecision:"pending",createdAt:now,updatedAt:now});
   rows.push({id:alias,flow:aliasFlow,previous:{requesterFinalApprovalAt:11,recipientFinalApprovalAt:12,requesterExplicitFinalAt:13,recipientExplicitFinalAt:14}});
  }
  const original=await ctx.db.insert("interestFlowEvents",{interestId:id,interestFlowId:flow,actor:"system",eventType:"historical_receipt",createdAt:1});
  return {id,flow,rows,original};
 });return {t,...data};
}
for(const mode of ["ordinary","female","alias"] as const)test.each(["m","f"])(`${mode}: reopening preserves every previous approval timestamp (%s)`,async sessionHash=>{
 const f=await fixture(mode),started=Date.now();
 const original=await f.t.run(ctx=>ctx.db.get(f.original));
 await f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash,interestId:f.id});
 for(const row of f.rows){
  const events=await f.t.run(ctx=>ctx.db.query("interestFlowEvents").withIndex("by_interestId",q=>q.eq("interestId",row.id)).collect());
  const records=events.filter(e=>e.eventType==="final_approval_metadata_preserved");expect(records).toHaveLength(1);
  expect(JSON.parse(records[0].message!)).toEqual({reason:"held_connection_reopened",previous:row.previous});
  expect(records[0].createdAt).toBeGreaterThanOrEqual(started);
  const flow=await f.t.run(ctx=>ctx.db.get(row.flow));
  for(const key of ["requesterFinalApprovalAt","recipientFinalApprovalAt","requesterExplicitFinalAt","recipientExplicitFinalAt"] as const)expect(flow?.[key]).toBeUndefined();
  expect((await f.t.run(ctx=>ctx.db.get(row.id)))?.femaleWorkflow?.sisterConfirmedAt).toBeUndefined();
 }
 expect(await f.t.run(ctx=>ctx.db.get(f.original))).toEqual(original);
 const publicData=await f.t.query(api.applicantInterests.getDashboard,{sessionHash});
 expect(JSON.stringify(publicData)).not.toContain("final_approval_metadata_preserved");expect(JSON.stringify(publicData)).not.toContain("requesterExplicitFinalAt");
 await expect(f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash,interestId:f.id})).rejects.toThrow();
});

test.each(["m","f"])("legacy final decline preserves replaced approval evidence (%s)",async sessionHash=>{
 const f=await fixture("ordinary",false);
 await f.t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash,interestId:f.id,approved:false,decisionNote:"Private decline"});
 const records=await f.t.run(ctx=>ctx.db.query("interestFlowEvents").withIndex("by_interestId",q=>q.eq("interestId",f.id)).collect());
 const saved=records.filter(e=>e.eventType==="final_approval_metadata_preserved").map(e=>JSON.parse(e.message!));
 expect(saved).toContainEqual({reason:"final_decline",previous:f.rows[0].previous});
});
