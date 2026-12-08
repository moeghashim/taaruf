import { finalParticipants } from "./finalRequest";
import { makeFunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { interestBioVisible } from "./bioVisibility";
import { applicantApprovalNote } from "./contactGate";
import { commitmentProjection, commitment, hasConnectionFinalConsent, hasCurrentFinalConsent, holdStatus, reserve } from "./finalCommitment";
import { connectionPhotoSelector } from "../src/lib/connection-photo";
import type { Id } from "./_generated/dataModel";

const resolvePhoto = makeFunctionReference<"query", {adminSecret:string;sessionHash:string;interestId:Id<"interests">;photo:string;reviewTokenHash?:string}, string|null>("connectionPhotos:resolve");
const adminSecret = "selected-match-test";
afterEach(() => vi.unstubAllEnvs());
async function fixture(primaryFemale: boolean) {
 vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret);
 const t = convexTest(schema, modules);
 const data = await t.run(async ctx => {
  const now = Date.now();
  const photo = await ctx.storage.store(new Blob(["synthetic photo"], {type:"image/png"}));
  const base = {age:30,maritalStatus:"single",education:"College",job:"Synthetic",phone:"555",status:"approved" as const,profileCompletionStatus:"completed" as const,photoSharingPermission:"yes" as const,imageStorageIds:[photo],createdAt:now};
  const male=await ctx.db.insert("registrations",{...base,name:"Male",gender:"male",email:"m@selected.invalid"});
  const female=await ctx.db.insert("registrations",{...base,name:"Female",gender:"female",email:"f@selected.invalid"});
  for(const [registrationId,sessionHash] of [[male,"m"],[female,"f"]] as const) await ctx.db.insert("applicantSessions",{registrationId,sessionHash,createdAt:now,expiresAt:now+86400000});
  async function event(code:string) {return ctx.db.insert("events",{title:"Synthetic",eventCode:code,eventMonth:"2026-12",series:"test",location:"Test",status:"completed",startsAt:now,endsAt:now,maleCapacity:2,femaleCapacity:2,createdAt:now,updatedAt:now});}
  const eventId=await event("selected"),otherEvent=await event("independent");
  async function interest(femaleReview:boolean,event:Id<"events">,legacy:boolean) {
   const fromRegistrationId=femaleReview?female:male,toRegistrationId=femaleReview?male:female;
   const id=await ctx.db.insert("interests",{fromRegistrationId,toRegistrationId,eventId:event,source:"admin_entered",status:"active",visibility:"admin_actionable",senderPhotoConsent:"yes",...(femaleReview?{femaleWorkflow:{state:"pending_admin_approval" as const,brotherAcceptedAt:now,reviewTokenHash:"a".repeat(64),reviewExpiresAt:now+86400000}}:{}),createdAt:now,updatedAt:now});
   const flow=await ctx.db.insert("interestFlows",{interestId:id,fromRegistrationId,toRegistrationId,flowStatus:"awaiting_final_approvals",recipientDecision:"accepted",requesterFinalApproval:legacy?"approved":"pending",recipientFinalApproval:legacy?"approved":"pending",...(legacy?{requesterFinalApprovalAt:1,recipientFinalApprovalAt:1,requesterExplicitFinalAt:1,recipientExplicitFinalAt:1}:{}),photoDecision:"pending",bioVisibleAt:now,createdAt:now,updatedAt:now});
   return {id,flow};
  }
  const ordinary=await interest(false,eventId,true),review=await interest(true,eventId,true);
  const independent=await interest(false,eventId,false),differentEvent=await interest(false,otherEvent,false);
  const match=await ctx.db.insert("matches",{maleRegistrationId:male,femaleRegistrationId:female,interestId:primaryFemale?review.id:ordinary.id,interestType:"mutual_interest",status:"reviewing",contactGate:"pending_admin_approval",createdAt:now,updatedAt:now});
  for(const row of [ordinary,review])await ctx.db.patch(row.id,{matchId:match,status:"converted_to_match"});
  return {male,female,photo,ordinary,review,independent,differentEvent,match};
 });
 const approve=(femaleReview:boolean,actor:"m"|"f")=>femaleReview
  ? actor==="m"?t.mutation(api.femaleInterestWorkflow.brotherFinal,{sessionHash:actor,interestId:data.review.id,approved:true,confirmationAcknowledged:true,reviewTokenHash:"a".repeat(64)})
   :t.mutation(api.femaleInterestWorkflow.confirm,{sessionHash:actor,interestId:data.review.id,confirmed:true,confirmationAcknowledged:true})
  :t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:actor,interestId:data.ordinary.id,approved:true,confirmationAcknowledged:true});
 return {t,...data,approve};
}

for(const firstFemale of [false,true]) test.each(["m","f"] as const)(`selected match survives confirmation through ${firstFemale?"female":"ordinary"} row (%s first)`,async first=>{
 const f=await fixture(firstFemale);
 const chosen=[{id:f.ordinary.id,token:"ordinary"},{id:f.review.id,token:"female"}];
 const shares: {id:Id<"profileShares">;token:string;chosen:boolean}[]=[];
 for(const row of chosen)for(const explicitMatch of [false,true]){
  const token=row.token+String(explicitMatch);
  shares.push({id:await f.t.mutation(api.profileShares.create,{adminSecret,ownerRegistrationId:f.male,recipientRegistrationId:f.female,interestId:row.id,...(explicitMatch?{matchId:f.match}:{}),shareToken:token,includeImages:true}),token,chosen:true});
 }
 shares.push({id:await f.t.mutation(api.profileShares.create,{adminSecret,ownerRegistrationId:f.male,recipientRegistrationId:f.female,matchId:f.match,shareToken:"match-only",includeImages:true}),token:"match-only",chosen:true});
 for(const [row,token] of [[f.independent,"same-event"],[f.differentEvent,"other-event"]] as const) shares.push({id:await f.t.mutation(api.profileShares.create,{adminSecret,ownerRegistrationId:f.male,recipientRegistrationId:f.female,interestId:row.id,shareToken:token,includeImages:true}),token,chosen:false});
 await f.approve(firstFemale,first);
 for(const row of [f.ordinary,f.review]){
  expect((await f.t.run(ctx=>ctx.db.get(row.id)))?.finalHoldAt).toBeUndefined();
  expect(await f.t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(row.id))!))).toBeNull();
  expect(await f.t.run(async ctx=>interestBioVisible(ctx,(await ctx.db.get(row.id))!))).toBe(true);
 }
 expect((await f.t.run(ctx=>ctx.db.get(f.match)))?.finalHoldAt).toBeUndefined();
 for(const sessionHash of ["m","f"]) {
  expect(await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash,interestId:f.review.id,reviewTokenHash:"a".repeat(64)})).toMatchObject({profile:{email:null,phone:null}});
  expect(await f.t.query(resolvePhoto,{adminSecret,sessionHash,interestId:f.review.id,photo:connectionPhotoSelector({interestId:f.review.id},f.photo),reviewTokenHash:"a".repeat(64)})).toBeTruthy();
  expect(await f.t.query(resolvePhoto,{adminSecret,sessionHash,interestId:f.ordinary.id,photo:connectionPhotoSelector({interestId:f.ordinary.id},f.photo)})).toBeTruthy();
 }
 const other=first==="m"?"f":"m";
 expect(await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash:other,interestId:f.review.id})).toMatchObject({ownDecision:"pending",ownActionStage:"final"});
 const dashboard=await f.t.query(api.applicantInterests.getDashboard,{sessionHash:other});
 expect([...dashboard.inbound,...dashboard.outbound].find(r=>r.interestId===f.ordinary.id)).toMatchObject({holdStatus:null,ownFinalApproval:"pending",canFinalApprove:true});
 for(const share of shares){
  const row=await f.t.run(ctx=>ctx.db.get(share.id));
  const publicShare=await f.t.query(api.profileShares.getByShareToken,{shareToken:share.token});
  const photo=connectionPhotoSelector({shareToken:share.token},f.photo);
  if(share.chosen){expect(row?.revokedAt).toBeUndefined();expect(publicShare?.images).toHaveLength(1);expect(await f.t.query(api.profileShares.resolvePhoto,{adminSecret,shareToken:share.token,photo})).toBeTruthy();}
  else {expect(row?.revokedAt).toBeTypeOf("number");expect(publicShare).toBeNull();expect(await f.t.query(api.profileShares.resolvePhoto,{adminSecret,shareToken:share.token,photo})).toBeNull();}
 }
 for(const row of [f.independent,f.differentEvent]){
  expect(await f.t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(row.id))!))).toBe("held");
  expect(await f.t.run(async ctx=>interestBioVisible(ctx,(await ctx.db.get(row.id))!))).toBe(false);
  expect(await f.t.run(async ctx=>hasCurrentFinalConsent(ctx,(await ctx.db.get(row.id))!,await ctx.db.get(row.flow),f.male))).toBe(false);
  await expect(f.t.query(resolvePhoto,{adminSecret,sessionHash:"f",interestId:row.id,photo:connectionPhotoSelector({interestId:row.id},f.photo)})).rejects.toThrow();
  await expect(f.t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:other,interestId:row.id,approved:true,confirmationAcknowledged:true})).rejects.toThrow();
 }
 await expect(f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"contact_shared"})).rejects.toThrow("fresh final approval");
 await f.approve(!firstFemale,other);
 for(const row of [f.ordinary,f.review]) expect(await f.t.run(async ctx=>applicantApprovalNote(ctx,(await ctx.db.get(row.id))!,f.male))).toBe("both_approved");
 await f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"contact_shared"});
 expect((await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash:"m",interestId:f.review.id})).profile.email).toBe("f@selected.invalid");
});

for(const directMatch of [false,true])test(`reservation validates the complete selected match scope (direct match=${directMatch})`,async()=>{
 const f=await fixture(false);
 await f.t.run(async ctx=>{const other=(await ctx.db.get(f.differentEvent.id))!;await ctx.db.patch(f.review.id,{eventId:other.eventId});});
 const before=await f.t.run(async ctx=>({person:await ctx.db.get(f.male),interest:await ctx.db.get(f.ordinary.id)}));
 await expect(f.t.run(async ctx=>reserve(ctx,f.male,directMatch?{match:(await ctx.db.get(f.match))!}:{interest:(await ctx.db.get(f.ordinary.id))!},true))).rejects.toThrow("Linked event mismatch");
 expect(await f.t.run(async ctx=>({person:await ctx.db.get(f.male),interest:await ctx.db.get(f.ordinary.id)}))).toEqual(before);
});

test("direct match reservation preserves only its validated linked shares and interests",async()=>{
 const f=await fixture(false);
 const selected=await f.t.mutation(api.profileShares.create,{adminSecret,ownerRegistrationId:f.male,recipientRegistrationId:f.female,interestId:f.review.id,shareToken:"direct-selected",includeImages:true});
 const forged=await f.t.run(ctx=>ctx.db.insert("profileShares",{ownerRegistrationId:f.male,recipientRegistrationId:f.female,interestId:f.independent.id,matchId:f.match,shareToken:"wrong-scope",includeImages:true,status:"shared",createdAt:Date.now(),updatedAt:Date.now()}));
 await f.t.run(async ctx=>reserve(ctx,f.male,{match:(await ctx.db.get(f.match))!},true));
 for(const row of [f.ordinary,f.review])expect((await f.t.run(ctx=>ctx.db.get(row.id)))?.finalHoldAt).toBeUndefined();
 expect((await f.t.run(ctx=>ctx.db.get(selected)))?.revokedAt).toBeUndefined();
 expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"direct-selected"})).not.toBeNull();
 expect((await f.t.run(ctx=>ctx.db.get(forged)))?.revokedAt).toBeTypeOf("number");
 expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"wrong-scope"})).toBeNull();
 expect(await f.t.run(async ctx=>holdStatus(ctx,(await ctx.db.get(f.independent.id))!))).toBe("held");
 await expect(f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"contact_shared"})).rejects.toThrow("fresh final approval");
});

test.each(["m","f"] as const)("linked recertification preserves source and sibling approval evidence (%s first)",async first=>{
 const f=await fixture(false);
 await f.t.run(async ctx=>{const row=(await ctx.db.get(f.review.id))!;await ctx.db.patch(row._id,{femaleWorkflow:{...row.femaleWorkflow!,sisterConfirmedAt:5}});});
 await f.approve(false,first);await f.approve(true,first==="m"?"f":"m");
 const audit=async()=>f.t.run(async ctx=>{
  const all=await ctx.db.query("interestFlowEvents").collect();
  return all.filter(e=>e.eventType==="final_approval_metadata_preserved");
 });
 const records=await audit();
 for(const row of [f.ordinary,f.review]){
  const previous=records.filter(e=>e.interestId===row.id).map(e=>JSON.parse(e.message!).previous);
  expect(previous).toContainEqual(expect.objectContaining({requesterFinalApprovalAt:1,recipientFinalApprovalAt:1,requesterExplicitFinalAt:1,recipientExplicitFinalAt:1}));
  expect(records.some(e=>e.interestId===row.id&&JSON.parse(e.message!).reason==="bilateral_join")).toBe(true);
 }
 expect(records.filter(e=>e.interestId===f.review.id).map(e=>JSON.parse(e.message!).previous)).toContainEqual(expect.objectContaining({sisterConfirmedAt:5}));
 await f.approve(false,first);
 expect(await audit()).toEqual(records);
 for(const sessionHash of ["m","f"]){
  const publicReview=await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash,interestId:f.review.id});
  expect(JSON.stringify(publicReview)).not.toContain("final_approval_metadata_preserved");
  expect(JSON.stringify(publicReview)).not.toContain("requesterExplicitFinalAt");
 }
});

for(const throughFemale of [false,true])test.each(["m","f"] as const)(`linked consent projections and retries retain source provenance (${throughFemale}, %s)`,async first=>{
 const f=await fixture(throughFemale),actor=first==="m"?f.male:f.female;
 await f.approve(throughFemale,first);
 const before=await f.t.run(async ctx=>({person:await ctx.db.get(actor),interest:await ctx.db.get(f.review.id),ordinary:await ctx.db.get(f.ordinary.flow),review:await ctx.db.get(f.review.flow),events:await ctx.db.query("interestFlowEvents").collect()}));
 const dashboard=await f.t.query(api.applicantInterests.getDashboard,{sessionHash:first});
 expect([...dashboard.inbound,...dashboard.outbound].find(r=>r.interestId===f.ordinary.id)).toMatchObject({ownFinalApproval:"approved",canFinalApprove:false,canCloseCommitment:true});
 expect(await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash:first,interestId:f.review.id})).toMatchObject({ownDecision:"approved",ownAction:null,canCloseCommitment:true});
 await expect(f.t.run(ctx=>finalParticipants(ctx,f.ordinary.id,actor))).rejects.toThrow("Own decision already recorded");
 if(first==="m")expect(await f.t.mutation(api.femaleInterestWorkflow.respond,{sessionHash:first,interestId:f.review.id,decision:"accept",reviewTokenHash:"a".repeat(64)})).toMatchObject({ownDecision:"approved"});
 await f.approve(!throughFemale,first);
 expect(await f.t.run(async ctx=>({person:await ctx.db.get(actor),interest:await ctx.db.get(f.review.id),ordinary:await ctx.db.get(f.ordinary.flow),review:await ctx.db.get(f.review.flow),events:await ctx.db.query("interestFlowEvents").collect()}))).toEqual(before);
 for(const row of [f.independent,f.differentEvent])expect(await f.t.run(async ctx=>hasConnectionFinalConsent(ctx,(await ctx.db.get(row.id))!,await ctx.db.get(row.flow),actor))).toBe(false);
 const other=first==="m"?"f":"m";
 await f.approve(!throughFemale,other);
 for(const sessionHash of [first,other]){
  const d=await f.t.query(api.applicantInterests.getDashboard,{sessionHash});
  expect([...d.inbound,...d.outbound].find(r=>r.interestId===f.ordinary.id)).toMatchObject({ownFinalApproval:"approved",canFinalApprove:false,canCloseCommitment:true});
  expect(await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash,interestId:f.review.id})).toMatchObject({ownDecision:"approved",ownAction:null,canCloseCommitment:true});
 }
 await expect(f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret,interestId:f.review.id,reviewTokenHash:"b".repeat(64)})).rejects.toThrow("Review already decided");
 const source=throughFemale?f.review:f.ordinary;
 await f.t.run(ctx=>ctx.db.patch(source.flow,{[first===(throughFemale?"f":"m")?"requesterExplicitFinalAt":"recipientExplicitFinalAt"]:1}));
 for(const row of [f.ordinary,f.review])expect(await f.t.run(async ctx=>hasConnectionFinalConsent(ctx,(await ctx.db.get(row.id))!,await ctx.db.get(row.flow),actor))).toBe(false);
});

for(const throughFemale of [false,true])test.each(["m","f"] as const)(`linked consent owner can close through sibling (${throughFemale}, %s)`,async first=>{
 const f=await fixture(throughFemale),sibling=throughFemale?f.ordinary:f.review;
 await f.approve(throughFemale,first);
 await f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"paused"});
 await expect(f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:first,interestId:sibling.id})).rejects.toThrow("reason");
 expect((await f.t.run(ctx=>ctx.db.get(f.match)))?.status).toBe("paused");
 await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:first,interestId:sibling.id,decisionNote:"Private linked closure"});
 expect((await f.t.run(ctx=>ctx.db.get(f.match)))?.status).toBe("closed");
 expect(await f.t.run(ctx=>commitment(ctx,first==="m"?f.male:f.female))).toBeNull();
 expect(await f.t.run(ctx=>ctx.db.query("eventInterestWithdrawals").collect())).toEqual([]);
 for(const row of [f.ordinary,f.review])expect((await f.t.run(ctx=>ctx.db.get(row.id)))?.slotReturnedAt).toBeUndefined();
});

test.each(["event","identity","timestamp"])("linked projection rejects invalid source provenance (%s)",async invalid=>{
 const f=await fixture(false);await f.approve(false,"m");
 await f.t.run(async ctx=>{
  if(invalid==="event")await ctx.db.patch(f.review.id,{eventId:(await ctx.db.get(f.differentEvent.id))!.eventId});
  if(invalid==="identity")await ctx.db.patch(f.ordinary.flow,{fromRegistrationId:f.female});
  if(invalid==="timestamp")await ctx.db.patch(f.ordinary.flow,{requesterExplicitFinalAt:1});
 });
 expect(await f.t.run(async ctx=>hasConnectionFinalConsent(ctx,(await ctx.db.get(f.review.id))!,await ctx.db.get(f.review.flow),f.male))).toBe(false);
 expect(await f.t.run(async ctx=>commitmentProjection(ctx,(await ctx.db.get(f.review.id))!,f.male))).toMatchObject({canCloseCommitment:false});
});

for(const throughFemale of [false,true])test.each(["m","f"] as const)(`paused linked connection reopens without resuming (${throughFemale}, %s)`,async sessionHash=>{
 const f=await fixture(throughFemale),row=throughFemale?f.review:f.ordinary;
 await f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"paused"});
 await f.t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash,interestId:f.independent.id,approved:true,confirmationAcknowledged:true});
 await expect(f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash,interestId:row.id})).rejects.toThrow();
 await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash,interestId:f.independent.id,decisionNote:"Private competitor closure"});
 await expect(f.t.mutation(api.matches.resume,{adminSecret,id:f.match})).rejects.toThrow("hold");
 await f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash,interestId:row.id});
 expect((await f.t.run(ctx=>ctx.db.get(f.match)))?.status).toBe("paused");
 for(const linked of [f.ordinary,f.review]){
  const data=await f.t.run(async ctx=>({row:await ctx.db.get(linked.id),flow:await ctx.db.get(linked.flow),events:await ctx.db.query("interestFlowEvents").withIndex("by_interestId",q=>q.eq("interestId",linked.id)).collect()}));
  expect(data.row?.finalHoldAt).toBeUndefined();expect(data.row?.finalReopenedAt).toBeTypeOf("number");
  expect(data.flow).toMatchObject({requesterFinalApproval:"pending",recipientFinalApproval:"pending"});
  expect(data.flow?.requesterExplicitFinalAt).toBeUndefined();expect(data.flow?.recipientExplicitFinalAt).toBeUndefined();
  expect(data.events.filter(e=>e.eventType==="final_approval_metadata_preserved").map(e=>JSON.parse(e.message!))).toContainEqual({reason:"held_connection_reopened",previous:{requesterFinalApprovalAt:1,recipientFinalApprovalAt:1,requesterExplicitFinalAt:1,recipientExplicitFinalAt:1}});
 }
 await expect(f.approve(false,"m")).rejects.toThrow();await expect(f.approve(true,"f")).rejects.toThrow();
 const d=await f.t.query(api.applicantInterests.getDashboard,{sessionHash});
 expect([...d.inbound,...d.outbound].find(r=>r.interestId===f.ordinary.id)).toMatchObject({paused:true,canFinalApprove:false});
 await f.t.mutation(api.matches.resume,{adminSecret,id:f.match});
 await f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret,interestId:f.review.id,reviewTokenHash:"b".repeat(64)});
 await expect(f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash:"m",interestId:f.review.id,reviewTokenHash:"a".repeat(64)})).rejects.toThrow();
 await f.approve(false,"m");
 await expect(f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"contact_shared"})).rejects.toThrow("final approval");
 await f.t.mutation(api.femaleInterestWorkflow.confirm,{sessionHash:"f",interestId:f.review.id,confirmed:true,confirmationAcknowledged:true});
 await f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"contact_shared"});
 expect((await f.t.run(ctx=>ctx.db.get(f.independent.id)))?.status).toBe("closed");
 expect((await f.t.run(ctx=>ctx.db.get(f.differentEvent.id)))?.finalHoldAt).toBeTypeOf("number");
});

for(const femaleRow of [false,true])for(const released of [false,true])for(const paused of [false,true])test.each(["m","f"] as const)(`closure audit follows release evidence (female=${femaleRow}, released=${released}, paused=${paused}, %s)`,async sessionHash=>{
 const f=await fixture(femaleRow),row=femaleRow?f.review:f.ordinary;
 await f.approve(!femaleRow,sessionHash);
 if(released){
  await f.approve(femaleRow,sessionHash==="m"?"f":"m");
  await f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"contact_shared"});
 }
 if(paused)await f.t.mutation(api.matches.updateStatus,{adminSecret,id:f.match,status:"paused"});
 expect(await f.t.run(async ctx=>commitmentProjection(ctx,(await ctx.db.get(row.id))!,sessionHash==="m"?f.male:f.female))).toMatchObject({canCloseCommitment:true});
 const args={sessionHash,interestId:row.id,decisionNote:"Restricted audit reason",decisionRequestId:"audit-stage-closure-123"};
 await f.t.mutation(api.applicantInterests.closeConnection,args);
 await f.t.mutation(api.applicantInterests.closeConnection,args);
 const notes=await f.t.query(api.privateDecisionNotes.forSelection,{adminSecret,matchId:f.match});
 expect(notes).toHaveLength(1);expect(notes[0]).toMatchObject({action:"close",stage:released?"contacts_released":"final_commitment",note:args.decisionNote,authorRegistrationId:sessionHash==="m"?f.male:f.female});
 for(const bad of [undefined,"invalid"]){await expect(f.t.query(api.privateDecisionNotes.forSelection,{adminSecret:bad,interestId:row.id})).rejects.toThrow("Unauthorized");}
 for(const viewer of ["m","f"]){
  const dashboard=await f.t.query(api.applicantInterests.getDashboard,{sessionHash:viewer});
  expect(JSON.stringify(dashboard)).not.toContain(args.decisionNote);
  expect(JSON.stringify(await f.t.query(api.femaleInterestWorkflow.getDashboard,{sessionHash:viewer}))).not.toContain(args.decisionNote);
 }
 expect((await f.t.run(ctx=>ctx.db.get(f.match)))?.status).toBe("closed");
 expect(await f.t.run(ctx=>ctx.db.query("eventInterestWithdrawals").collect())).toEqual([]);
});

const releaseCases = [
 {gate:undefined,stamp:false,released:false},
 {gate:undefined,stamp:true,released:true},
 {gate:"pending_admin_approval" as const,stamp:false,released:false},
 {gate:"pending_admin_approval" as const,stamp:true,released:false},
 {gate:"contacts_released" as const,stamp:false,released:true},
 {gate:"contacts_released" as const,stamp:true,released:true},
];
for(const femaleRow of [false,true])for(const release of releaseCases)for(const evidence of ["none","admin","status","notification"] as const)test.each(["m","f"] as const)(`legacy closure audit gate=${release.gate}, stamp=${release.stamp}, evidence=${evidence}, female=${femaleRow} (%s)`,async sessionHash=>{
 const f=await fixture(femaleRow),row=femaleRow?f.review:f.ordinary;
 await f.approve(!femaleRow,sessionHash);
 await f.t.run(async ctx=>{
  await ctx.db.patch(f.match,{contactGate:release.gate,...(evidence==="admin"?{adminReleasedAt:1}:evidence==="status"?{status:"contact_shared" as const}:evidence==="notification"?{contactSharedNotificationSentAt:1}:{})});
  for(const linked of [f.ordinary,f.review])await ctx.db.patch(linked.flow,{contactSharedAt:release.stamp?1:undefined});
 });
 if(femaleRow){
  const access=await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash,interestId:row.id,...(sessionHash==="m"?{reviewTokenHash:"a".repeat(64)}:{})});
  expect(access.profile.email).toBe(release.stamp&&release.gate!=="pending_admin_approval"?(sessionHash==="m"?"f@selected.invalid":"m@selected.invalid"):null);
 }
 await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash,interestId:row.id,decisionNote:"Admin-only legacy audit"});
 const notes=await f.t.query(api.privateDecisionNotes.forSelection,{adminSecret,matchId:f.match});
 expect(notes).toHaveLength(1);expect(notes[0].stage).toBe(evidence!=="none"||release.released?"contacts_released":"final_commitment");
 await expect(f.t.query(api.privateDecisionNotes.forSelection,{matchId:f.match})).rejects.toThrow("Unauthorized");
 for(const viewer of ["m","f"]){
  expect(JSON.stringify(await f.t.query(api.applicantInterests.getDashboard,{sessionHash:viewer}))).not.toContain("Admin-only legacy audit");
  expect(JSON.stringify(await f.t.query(api.femaleInterestWorkflow.getDashboard,{sessionHash:viewer}))).not.toContain("Admin-only legacy audit");
 }
});
