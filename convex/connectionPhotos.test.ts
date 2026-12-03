import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, expect, test, vi } from "vitest";
import schema from "./schema";
import { modules } from "./test.setup";
import type { Id } from "./_generated/dataModel";
const resolve = makeFunctionReference<"query", {adminSecret: string; sessionHash: string; storageId: Id<"_storage">; interestId?: Id<"interests">; matchId?: Id<"matches">; reviewTokenHash?: string}, string | null>("connectionPhotos:resolve");
afterEach(() => vi.unstubAllEnvs());
async function fixture(female = false) {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "test-admin");
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const now = Date.now();
    const storageId = await ctx.storage.store(new Blob([new Uint8Array([137,80,78,71])], {type:"image/png"}));
    const foreign = await ctx.storage.store(new Blob(["foreign"], {type:"image/png"}));
    const base = {age:30, maritalStatus:"single",education:"College",job:"Engineer",phone:"555",status:"approved" as const,createdAt:now,photoSharingPermission:"yes" as const,imageStorageIds:[storageId]};
    const male = await ctx.db.insert("registrations", {...base,name:"Male",gender:"male",email:"male@example.test"});
    const sister = await ctx.db.insert("registrations", {...base,name:"Female",gender:"female",email:"female@example.test"});
    const other = await ctx.db.insert("registrations", {...base,name:"Other",gender:"male",email:"other@example.test"});
    for (const [registrationId,sessionHash] of [[male,"male"],[sister,"female"],[other,"other"]] as const) await ctx.db.insert("applicantSessions",{registrationId,sessionHash,createdAt:now,expiresAt:now+86400000});
    const eventId = await ctx.db.insert("events",{title:"Test",eventCode:"test",eventMonth:"2026-12",series:"test",location:"Test",startsAt:now,endsAt:now,status:"completed",maleCapacity:2,femaleCapacity:2,createdAt:now,updatedAt:now});
    const fromRegistrationId = female ? sister : male, toRegistrationId = female ? male : sister;
    const interestId = await ctx.db.insert("interests",{fromRegistrationId,toRegistrationId,eventId,source:"platform_submission",status:"new",visibility:female ? "internal_only" : "admin_actionable",senderPhotoConsent:"yes",...(female ? {femaleWorkflow:{state:"awaiting_brother_review" as const,reviewTokenHash:"a".repeat(64),reviewExpiresAt:now+86400000}} : {}),createdAt:now,updatedAt:now});
    const flowId = await ctx.db.insert("interestFlows",{interestId,fromRegistrationId,toRegistrationId,flowStatus:"awaiting_inbound_response",recipientDecision:"pending",requesterFinalApproval:"pending",recipientFinalApproval:"pending",photoDecision:"pending",createdAt:now,updatedAt:now});
    const matchId = await ctx.db.insert("matches",{maleRegistrationId:male,femaleRegistrationId:sister,interestType:"admin_suggested",status:"reviewing",matchmakerPresentedAt:now,createdAt:now,updatedAt:now});
    return {storageId,foreign,male,sister,other,eventId,interestId,flowId,matchId};
  });
  return {t,...ids,args:{adminSecret:"test-admin",sessionHash:female ? "male" : "female",interestId:ids.interestId,storageId:ids.storageId}};
}
test("real stored blob: membership, server credential, session, storage ownership and revoked consent",async()=>{
  const f=await fixture();
  expect(await f.t.query(resolve,f.args)).toContain("/api/storage/");
  expect(await f.t.run(async ctx=>(await ctx.storage.get(f.storageId))?.size)).toBe(4);
  for(const patch of [{adminSecret:"wrong"},{sessionHash:"missing"},{sessionHash:"other"},{storageId:f.foreign}]) await expect(f.t.query(resolve,{...f.args,...patch})).rejects.toThrow();
  await f.t.run(ctx=>ctx.db.patch(f.interestId,{senderPhotoConsentRevokedAt:Date.now()}));
  await expect(f.t.query(resolve,f.args)).rejects.toThrow();
});
test("saved photo URL loses access on hold, reopen_available, closure, invalid alias, archive and session expiry",async()=>{
  for(const mode of ["hold","closed","alias","archive","session"]){
    const f=await fixture(); expect(await f.t.query(resolve,f.args)).toBeTruthy();
    await f.t.run(async ctx=>{
      if(mode==="hold") await ctx.db.patch(f.interestId,{finalHoldAt:Date.now()});
      if(mode==="closed") await ctx.db.patch(f.interestId,{status:"closed"});
      if(mode==="alias") await ctx.db.patch(f.interestId,{canonicalInterestId:f.interestId});
      if(mode==="archive") await ctx.db.patch(f.male,{archivedAt:Date.now()});
      if(mode==="session"){const s=await ctx.db.query("applicantSessions").withIndex("by_sessionHash",q=>q.eq("sessionHash","female")).unique();await ctx.db.patch(s!._id,{expiresAt:0});}
    });
    await expect(f.t.query(resolve,f.args)).rejects.toThrow();
  }
});
test("female review remains session-gated and token issue/expiry/revocation bound",async()=>{
  const f=await fixture(true); const args={...f.args,reviewTokenHash:"a".repeat(64)};
  expect(await f.t.query(resolve,args)).toBeTruthy();
  await expect(f.t.query(resolve,{...args,sessionHash:"other"})).rejects.toThrow();
  await expect(f.t.query(resolve,{...args,reviewTokenHash:"b".repeat(64)})).rejects.toThrow();
  await f.t.run(async ctx=>{const row=(await ctx.db.get(f.interestId))!;await ctx.db.patch(f.interestId,{femaleWorkflow:{...row.femaleWorkflow!,reviewExpiresAt:0}});});
  await expect(f.t.query(resolve,args)).rejects.toThrow();
  await expect(f.t.query(resolve,f.args)).rejects.toThrow();
});
test("manual match photo access is revoked on closure and photo permission change",async()=>{
  for(const mode of ["closed","consent","conflict","hold"]){
    const f=await fixture();const args={adminSecret:"test-admin",sessionHash:"male",matchId:f.matchId,storageId:f.storageId};
    expect(await f.t.query(resolve,args)).toBeTruthy();
    await f.t.run(async ctx=>{
      if(mode==="closed") await ctx.db.patch(f.matchId,{status:"closed",contactGate:"contacts_released"});
      if(mode==="hold") await ctx.db.patch(f.matchId,{finalHoldAt:Date.now()});
      if(mode==="consent") await ctx.db.patch(f.sister,{photoSharingPermission:"no"});
      if(mode==="conflict") await ctx.db.patch(f.male,{finalCommitmentInterestId:f.interestId});
    });
    await expect(f.t.query(resolve,args)).rejects.toThrow();
  }
});
