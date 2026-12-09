import { connectionPhotoSelector } from "../src/lib/connection-photo";
import { api } from "./_generated/api";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, expect, test, vi } from "vitest";
import schema from "./schema";
import { modules } from "./test.setup";
import type { Id } from "./_generated/dataModel";
import { interestBioVisible } from "./bioVisibility";
const resolve = makeFunctionReference<"query", {adminSecret: string; sessionHash: string; photo: string; interestId?: Id<"interests">; matchId?: Id<"matches">; reviewTokenHash?: string}, string | null>("connectionPhotos:resolve");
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
  return {t,...ids,args:{adminSecret:"test-admin",sessionHash:female ? "male" : "female",interestId:ids.interestId,photo:connectionPhotoSelector({interestId:ids.interestId},ids.storageId)}};
}
// Policy oracle: selected-event access is required for both participants on
// every connection-bound read, even with valid stored photos and prior consent.
// This matrix rejects a saved photo URL or bio grant surviving audience removal.
for (const female of [false, true]) for (const removed of ["male", "female"] as const) {
  test(`selected event revokes bio, session photo and bearer photo: female=${female}, removed=${removed}`, async () => {
    const f = await fixture(female);
    await f.t.run(async ctx => {
      const interest = (await ctx.db.get(f.interestId))!;
      await ctx.db.patch(f.flowId, { recipientDecision: "accepted", bioVisibleAt: Date.now() });
      if (female) await ctx.db.patch(f.interestId, { femaleWorkflow: { ...interest.femaleWorkflow!, state: "awaiting_sister_confirmation", brotherAcceptedAt: Date.now() } });
      await ctx.db.patch(f.eventId, { visibility: "selected", selectedApplicantIds: [f.male, f.sister] });
      if (!female) await ctx.db.insert("profileShares", { ownerRegistrationId: f.male, recipientRegistrationId: f.sister, interestId: f.interestId, shareToken: "audience-photo", includeImages: true, status: "shared", createdAt: Date.now(), updatedAt: Date.now() });
    });
    const bio = () => f.t.run(async ctx => interestBioVisible(ctx, (await ctx.db.get(f.interestId))!));
    const bearer = () => f.t.query(api.profileShares.resolvePhoto, { adminSecret: "test-admin", shareToken: "audience-photo", photo: connectionPhotoSelector({ shareToken: "audience-photo" }, f.storageId) });
    expect(await bio()).toBe(true);
    for (const sessionHash of ["male", "female"]) expect(await f.t.query(resolve, { ...f.args, sessionHash })).toBeTruthy();
    if (!female) expect(await bearer()).toBeTruthy();
    await f.t.run(ctx => ctx.db.patch(f.eventId, { selectedApplicantIds: [removed === "male" ? f.sister : f.male] }));
    expect(await bio()).toBe(false);
    for (const sessionHash of ["male", "female"]) await expect(f.t.query(resolve, { ...f.args, sessionHash })).rejects.toThrow("unavailable");
    if (!female) expect(await bearer()).toBeNull();
  });
}
test("real stored blob: membership, server credential, session, storage ownership and revoked consent",async()=>{
  const f=await fixture();
  expect(await f.t.query(resolve,f.args)).toContain("/api/storage/");
  expect(await f.t.run(async ctx=>(await ctx.storage.get(f.storageId))?.size)).toBe(4);
  for(const patch of [{adminSecret:"wrong"},{sessionHash:"missing"},{sessionHash:"other"},{photo:connectionPhotoSelector({interestId:f.interestId},f.foreign)}]) await expect(f.t.query(resolve,{...f.args,...patch})).rejects.toThrow();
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
    const f=await fixture();const args={adminSecret:"test-admin",sessionHash:"male",matchId:f.matchId,photo:connectionPhotoSelector({matchId:f.matchId},f.storageId)};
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

test("canonical reopen resets alias holds and consent while restoring session photo review", async () => {
  const f = await fixture(true);
  const alias = await f.t.run(async ctx => {
    const row = (await ctx.db.get(f.interestId))!;
    await ctx.db.patch(f.matchId, {status: "closed"});
    await ctx.db.patch(f.interestId, {finalHoldAt: 1, femaleWorkflow: {...row.femaleWorkflow!, state: "awaiting_sister_confirmation", brotherAcceptedAt: 1}});
    await ctx.db.patch(f.flowId, {recipientDecision: "accepted", bioVisibleAt: 1, requesterFinalApproval: "approved", requesterExplicitFinalAt: 1});
    const id = await ctx.db.insert("interests", {fromRegistrationId: f.male, toRegistrationId: f.sister, eventId: f.eventId, source: "platform_submission", visibility: "admin_actionable", status: "new", canonicalInterestId: f.interestId, finalHoldAt: 1, senderPhotoConsent: "yes", createdAt: 1, updatedAt: 1});
    const flowId = await ctx.db.insert("interestFlows", {interestId: id, fromRegistrationId: f.male, toRegistrationId: f.sister, flowStatus: "awaiting_inbound_response", recipientDecision: "pending", requesterFinalApproval: "approved", requesterExplicitFinalAt: 1, recipientFinalApproval: "pending", photoDecision: "pending", createdAt: 1, updatedAt: 1});
    return {id, flowId};
  });
  await expect(f.t.query(resolve, f.args)).rejects.toThrow();
  await f.t.mutation(api.applicantInterests.reopenHeldConnection, {sessionHash: "male", interestId: f.interestId});
  for (const id of [f.interestId, alias.id]) {
    const row = await f.t.run(ctx => ctx.db.get(id));
    expect(row?.finalHoldAt).toBeUndefined();
    expect(row?.finalReopenedAt).toBeTypeOf("number");
  }
  for (const id of [f.flowId, alias.flowId]) expect(await f.t.run(ctx => ctx.db.get(id))).toMatchObject({requesterFinalApproval: "pending", recipientFinalApproval: "pending"});
  expect(await f.t.query(resolve, f.args)).toBeTruthy();
  await expect(f.t.query(resolve, {...f.args, reviewTokenHash: "a".repeat(64)})).rejects.toThrow();
});

test("bearer share photo URLs reauthorize holds and exact storage ownership", async () => {
  const f = await fixture();
  await f.t.run(ctx => ctx.db.insert("profileShares", {ownerRegistrationId: f.male, recipientRegistrationId: f.sister, interestId: f.interestId, shareToken: "saved-share", includeImages: true, status: "shared", createdAt: Date.now(), updatedAt: Date.now()}));
  const projection = await f.t.query(api.profileShares.getByShareToken, {shareToken: "saved-share"});
  const saved = new URL(projection!.images[0].url, "https://portal.test");
  expect(saved.pathname).toBe("/api/applicant/connection-photo");
  const args = {adminSecret: "test-admin", shareToken: saved.searchParams.get("shareToken")!, photo: saved.searchParams.get("photo")!};
  expect(await f.t.query(api.profileShares.resolvePhoto, args)).toBeTruthy();
  expect(await f.t.query(api.profileShares.resolvePhoto, {...args, photo: connectionPhotoSelector({shareToken:args.shareToken},f.foreign)})).toBeNull();
  await f.t.run(ctx => ctx.db.patch(f.interestId, {finalHoldAt: Date.now()}));
  expect(await f.t.query(api.profileShares.resolvePhoto, args)).toBeNull();
  expect(await f.t.query(api.profileShares.getByShareToken, {shareToken: "saved-share"})).toBeNull();
});

test("synthetic exposed-asset rotation preserves bytes, references, ownership and share lifecycle", async () => {
  const f = await fixture();
  const shareId = await f.t.run(async ctx => {
    await ctx.db.patch(f.sister, {imageStorageIds: []});
    await ctx.db.patch(f.other, {imageStorageIds: []});
    await ctx.db.insert("photoUploads", {storageId: f.storageId, registrationId: f.male, createdAt: 1});
    return ctx.db.insert("profileShares", {ownerRegistrationId: f.male, recipientRegistrationId: f.sister, interestId: f.interestId, shareToken: "rotation", includeImages: true, status: "shared", createdAt: Date.now(), updatedAt: Date.now()});
  });
  const before = await f.t.run(async ctx => {
    const blob = (await ctx.storage.get(f.storageId))!;
    return {person: await ctx.db.get(f.male), share: await ctx.db.get(shareId), flow: await ctx.db.get(f.flowId), bytes: await blob.arrayBuffer(), contentType: blob.type};
  });
  const original = new Uint8Array(before.bytes);
  const replacement = await f.t.run(ctx => ctx.storage.store(new Blob([original], {type: "image/png"})));
  expect(replacement).not.toBe(f.storageId);
  const copied = await f.t.run(async ctx => {
    const blob = (await ctx.storage.get(replacement))!;
    return {bytes: await blob.arrayBuffer(), contentType: blob.type};
  });
  expect(new Uint8Array(copied.bytes)).toEqual(original);
  expect(copied.contentType).toBe(before.contentType);
  await f.t.run(async ctx => {
    const person = (await ctx.db.get(f.male))!;
    expect(person.imageStorageIds).toEqual([f.storageId]);
    const claim = await ctx.db.query("photoUploads").withIndex("by_storageId", q => q.eq("storageId", f.storageId)).unique();
    expect(claim?.registrationId).toBe(f.male);
    await ctx.db.patch(f.male, {imageStorageIds: [replacement]});
    await ctx.db.patch(claim!._id, {storageId: replacement});
  });
  const args = {adminSecret: "test-admin", shareToken: "rotation", photo: connectionPhotoSelector({shareToken:"rotation"},replacement)};
  expect(await f.t.query(api.profileShares.resolvePhoto, args)).toBeTruthy();
  await f.t.run(ctx => ctx.storage.delete(f.storageId));
  expect(await f.t.run(ctx => ctx.storage.get(f.storageId))).toBeNull();
  expect(await f.t.query(api.profileShares.resolvePhoto, {...args, photo: connectionPhotoSelector({shareToken:args.shareToken},f.storageId)})).toBeNull();
  expect(await f.t.query(api.profileShares.resolvePhoto, args)).toBeTruthy();
  expect(await f.t.run(ctx => ctx.db.get(f.male))).toEqual({...before.person, imageStorageIds: [replacement]});
  expect(await f.t.run(ctx => ctx.db.get(shareId))).toEqual(before.share);
  expect(await f.t.run(ctx => ctx.db.get(f.flowId))).toEqual(before.flow);
  await f.t.run(ctx => ctx.db.patch(f.interestId, {finalHoldAt: Date.now()}));
  expect(await f.t.query(api.profileShares.resolvePhoto, args)).toBeNull();
});

test("fresh linked shares issue after reopening while previous share capabilities stay revoked", async () => {
  const f = await fixture();
  const reopenedAt = Date.now() - 1000;
  await f.t.run(async ctx => {
    await ctx.db.patch(f.male, {profileCompletionStatus:"completed"});
    await ctx.db.insert("profileShares", {ownerRegistrationId:f.male,recipientRegistrationId:f.sister,interestId:f.interestId,shareToken:"before-reopen",includeImages:true,status:"shared",createdAt:reopenedAt-1,updatedAt:reopenedAt-1});
    await ctx.db.patch(f.interestId, {finalReopenedAt:reopenedAt});
  });
  expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"before-reopen"})).toBeNull();
  await f.t.mutation(api.profileShares.create,{adminSecret:"test-admin",ownerRegistrationId:f.male,recipientRegistrationId:f.sister,interestId:f.interestId,shareToken:"after-reopen",includeImages:true});
  const share = await f.t.query(api.profileShares.getByShareToken,{shareToken:"after-reopen"});
  expect(share?.includeImages).toBe(true);
  expect(share?.images).toHaveLength(1);
  expect(await f.t.query(api.profileShares.resolvePhoto,{adminSecret:"test-admin",shareToken:"after-reopen",photo:connectionPhotoSelector({shareToken:"after-reopen"},f.storageId)})).toBeTruthy();
  expect(await f.t.query(api.profileShares.resolvePhoto,{adminSecret:"test-admin",shareToken:"before-reopen",photo:connectionPhotoSelector({shareToken:"before-reopen"},f.storageId)})).toBeNull();
});

test("fresh female token after reopening works for review, initial/final response and photos", async () => {
  const f = await fixture(true), oldToken = "a".repeat(64), freshToken = "b".repeat(64);
  await f.t.run(ctx=>ctx.db.patch(f.interestId,{finalHoldAt:1}));
  await f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash:"male",interestId:f.interestId});
  const args = {sessionHash:"male",interestId:f.interestId};
  await expect(f.t.query(api.femaleInterestWorkflow.getReviewAccess,{...args,reviewTokenHash:oldToken})).rejects.toThrow("expired or invalid");
  await expect(f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:f.interestId,reviewTokenHash:oldToken})).rejects.toThrow("fresh review token");
  await f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:f.interestId,reviewTokenHash:freshToken});
  for (const sessionHash of ["male","female"]) {
    await expect(f.t.query(api.femaleInterestWorkflow.getReviewAccess,{...args,sessionHash,reviewTokenHash:oldToken})).rejects.toThrow("expired or invalid");
    expect(await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{...args,sessionHash,reviewTokenHash:freshToken})).toMatchObject({state:"in_review"});
  }
  await expect(f.t.query(resolve,{...f.args,reviewTokenHash:oldToken})).rejects.toThrow();
  expect(await f.t.query(resolve,{...f.args,reviewTokenHash:freshToken})).toBeTruthy();
  await expect(f.t.mutation(api.femaleInterestWorkflow.respond,{...args,reviewTokenHash:oldToken,decision:"accept"})).rejects.toThrow();
  await f.t.mutation(api.femaleInterestWorkflow.respond,{...args,reviewTokenHash:freshToken,decision:"accept"});
  await expect(f.t.mutation(api.femaleInterestWorkflow.brotherFinal,{...args,reviewTokenHash:oldToken,approved:true,confirmationAcknowledged:true})).rejects.toThrow();
  await f.t.mutation(api.femaleInterestWorkflow.brotherFinal,{...args,reviewTokenHash:freshToken,approved:true,confirmationAcknowledged:true});
  expect((await f.t.run(ctx=>ctx.db.get(f.male)))?.finalCommitmentInterestId).toBe(f.interestId);
});

test.each(["male", "female"])("accepted reopened review can issue a fresh token without repeating acceptance (%s first)", async first => {
  const f = await fixture(true), oldToken = "a".repeat(64), freshToken = "b".repeat(64);
  const review = {sessionHash:"male",interestId:f.interestId};
  await f.t.mutation(api.femaleInterestWorkflow.respond,{...review,reviewTokenHash:oldToken,decision:"accept"});
  const accepted = await f.t.run(async ctx=>({interest:await ctx.db.get(f.interestId),flow:await ctx.db.get(f.flowId)}));
  await expect(f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:f.interestId,reviewTokenHash:freshToken})).rejects.toThrow("Review already decided");
  const alternative = await f.t.run(async ctx => {
    const now = Date.now();
    const id = await ctx.db.insert("interests",{fromRegistrationId:f.other,toRegistrationId:f.sister,eventId:f.eventId,source:"admin_entered",visibility:"admin_actionable",status:"active",createdAt:now,updatedAt:now});
    await ctx.db.insert("interestFlows",{interestId:id,fromRegistrationId:f.other,toRegistrationId:f.sister,flowStatus:"awaiting_final_approvals",recipientDecision:"accepted",requesterFinalApproval:"pending",recipientFinalApproval:"pending",photoDecision:"pending",bioVisibleAt:now,createdAt:now,updatedAt:now});
    return id;
  });
  await f.t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"female",interestId:alternative,approved:true,confirmationAcknowledged:true});
  await expect(f.t.query(api.femaleInterestWorkflow.getReviewAccess,{...review,reviewTokenHash:oldToken})).rejects.toThrow();
  await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:"female",interestId:alternative,decisionNote:"Admin only"});
  await f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash:first,interestId:f.interestId});
  await expect(f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:f.interestId,reviewTokenHash:oldToken})).rejects.toThrow("fresh review token");
  expect(await f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:f.interestId,reviewTokenHash:freshToken})).toMatchObject({state:"awaiting_sister_confirmation"});
  const renewed = await f.t.run(async ctx=>({interest:await ctx.db.get(f.interestId),flow:await ctx.db.get(f.flowId)}));
  expect(renewed.interest?.femaleWorkflow).toMatchObject({state:"awaiting_sister_confirmation",brotherAcceptedAt:accepted.interest!.femaleWorkflow!.brotherAcceptedAt,reviewTokenHash:freshToken});
  expect(renewed.flow).toMatchObject({recipientDecision:"accepted",bioVisibleAt:accepted.flow!.bioVisibleAt,requesterFinalApproval:"pending",recipientFinalApproval:"pending"});
  for (const sessionHash of ["male","female"]) {
    await expect(f.t.query(api.femaleInterestWorkflow.getReviewAccess,{...review,sessionHash,reviewTokenHash:oldToken})).rejects.toThrow("expired or invalid");
    expect(await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{...review,sessionHash,reviewTokenHash:freshToken})).toMatchObject({ownActionStage:"final",profile:{email:null,phone:null}});
    await expect(f.t.query(resolve,{...f.args,sessionHash,reviewTokenHash:oldToken})).rejects.toThrow();
    expect(await f.t.query(resolve,{...f.args,sessionHash,reviewTokenHash:freshToken})).toBeTruthy();
  }
  await expect(f.t.mutation(api.femaleInterestWorkflow.respond,{...review,reviewTokenHash:oldToken,decision:"accept"})).rejects.toThrow();
  await expect(f.t.mutation(api.femaleInterestWorkflow.brotherFinal,{...review,reviewTokenHash:oldToken,approved:true,confirmationAcknowledged:true})).rejects.toThrow();
  await f.t.mutation(api.femaleInterestWorkflow.respond,{...review,reviewTokenHash:freshToken,decision:"accept"});
  expect(await f.t.run(ctx=>ctx.db.get(f.flowId))).toEqual(renewed.flow);
  const approve = (person: string) => person === "male"
    ? f.t.mutation(api.femaleInterestWorkflow.brotherFinal,{...review,reviewTokenHash:freshToken,approved:true,confirmationAcknowledged:true})
    : f.t.mutation(api.femaleInterestWorkflow.confirm,{sessionHash:"female",interestId:f.interestId,confirmed:true,confirmationAcknowledged:true});
  await approve(first);
  expect((await f.t.run(ctx=>ctx.db.get(f.interestId)))?.matchId).toBeUndefined();
  await approve(first === "male" ? "female" : "male");
  expect((await f.t.run(ctx=>ctx.db.get(f.interestId)))?.matchId).toBeDefined();
  await expect(f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:f.interestId,reviewTokenHash:"c".repeat(64)})).rejects.toThrow("Review already decided");
});

test.each([false,true])("ordinary/female and matchmaker photo output exposes only scope-bound selectors (%s)",async female=>{
 const f=await fixture(female);
 const projection=female?await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash:"male",interestId:f.interestId}):await f.t.query(api.applicantInterests.getDashboard,{sessionHash:"female"});
 expect(JSON.stringify(projection)).not.toContain(f.storageId);
 const urls=female?(projection as {profile:{imageUrls:string[]}}).profile.imageUrls:(projection as {inbound:{counterparty:{imageUrls:string[]}|null}[]}).inbound[0].counterparty!.imageUrls;
 const url=new URL(urls[0],"https://portal.test");
 expect(url.pathname).toBe("/api/applicant/connection-photo");expect(url.searchParams.has("storageId")).toBe(false);
 const photo=url.searchParams.get("photo")!;expect(photo).toMatch(/^[a-f0-9]{64}$/);
 expect(await f.t.query(resolve,{...f.args,photo})).toBeTruthy();
 await expect(f.t.query(resolve,{...f.args,photo:f.storageId})).rejects.toThrow();
 const manual=await f.t.query(api.matchmakerMatching.getMine,{sessionHash:"male"});
 expect(JSON.stringify(manual)).not.toContain(f.storageId);
 const manualPhoto=new URL(manual.matches[0].partner!.images[0].url,"https://portal.test").searchParams.get("photo")!;
 expect(manualPhoto).not.toBe(photo);
 await expect(f.t.query(resolve,{adminSecret:"test-admin",sessionHash:"male",matchId:f.matchId,photo})).rejects.toThrow();
 expect(await f.t.query(resolve,{adminSecret:"test-admin",sessionHash:"male",matchId:f.matchId,photo:manualPhoto})).toBeTruthy();
});

test("bearer photo projection omits storage IDs and rejects selectors from other scopes",async()=>{
 const f=await fixture();
 await f.t.run(ctx=>ctx.db.insert("profileShares",{ownerRegistrationId:f.male,recipientRegistrationId:f.sister,interestId:f.interestId,shareToken:"opaque-share",includeImages:true,status:"shared",createdAt:Date.now(),updatedAt:Date.now()}));
 const share=await f.t.query(api.profileShares.getByShareToken,{shareToken:"opaque-share"});
 expect(JSON.stringify(share)).not.toContain(f.storageId);expect(share!.owner).not.toHaveProperty("imageStorageIds");
 expect(share!.images[0]).not.toHaveProperty("storageId");
 const photo=new URL(share!.images[0].url,"https://portal.test").searchParams.get("photo")!;
 const args={adminSecret:"test-admin",shareToken:"opaque-share",photo};
 expect(await f.t.query(api.profileShares.resolvePhoto,args)).toBeTruthy();
 expect(await f.t.query(api.profileShares.resolvePhoto,{...args,photo:connectionPhotoSelector({shareToken:"another"},f.storageId)})).toBeNull();
 await f.t.run(ctx=>ctx.db.patch(f.interestId,{finalHoldAt:Date.now()}));
 expect(await f.t.query(api.profileShares.resolvePhoto,args)).toBeNull();
});

test.each([false,true])("private documented sister photos honor existing permission (%s)",async requested=>{
 const f=await fixture(true);
 await f.t.run(async ctx=>{
  await ctx.db.patch(f.interestId,{femaleWorkflow:{state:"private_documented"}});
  if(requested){await ctx.db.patch(f.male,{photoSharingPermission:"no"});await ctx.db.patch(f.flowId,{photoDecision:"approved",photoRequestedByRegistrationId:f.sister});}
 });
 const args={...f.args,sessionHash:"female"};
 const dashboard=await f.t.query(api.applicantInterests.getDashboard,{sessionHash:"female"});
 expect(dashboard.privateDocumented.find(r=>r.interestId===f.interestId)?.counterparty?.imageUrls).toHaveLength(1);
 expect(await f.t.query(resolve,args)).toBeTruthy();
 await expect(f.t.query(resolve,f.args)).rejects.toThrow();
 await expect(f.t.query(resolve,{...args,reviewTokenHash:"a".repeat(64)})).rejects.toThrow();
 await expect(f.t.query(resolve,{...args,photo:f.storageId})).rejects.toThrow();
 await expect(f.t.query(resolve,{...args,photo:connectionPhotoSelector({interestId:f.interestId},f.foreign)})).rejects.toThrow();
 await f.t.run(async ctx=>{await ctx.db.patch(f.male,{photoSharingPermission:"no"});await ctx.db.patch(f.flowId,{photoDecision:"declined"});});
 await expect(f.t.query(resolve,args)).rejects.toThrow();
 await f.t.run(ctx=>ctx.db.patch(f.male,{photoSharingPermission:"yes"}));
 await f.t.run(ctx=>ctx.db.patch(f.interestId,{finalHoldAt:Date.now()}));
 await expect(f.t.query(resolve,args)).rejects.toThrow();
});
