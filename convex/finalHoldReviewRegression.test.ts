import { connectionPhotoSelector } from "../src/lib/connection-photo";
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { createInterestWithRules } from "./interestRules";
import { finalParticipants } from "./finalRequest";
import { commitment, holdStatus } from "./finalCommitment";
import type { Id } from "./_generated/dataModel";

afterEach(() => vi.unstubAllEnvs());

async function fixture(mode: "ordinary" | "female" | "matchmaker") {
  const t = convexTest(schema, modules);
  const data = await t.run(async ctx => {
    const now = Date.now();
    const ids: Id<"registrations">[] = [];
    for (let i = 0; i < 6; i++) {
      const id = await ctx.db.insert("registrations", { name: "Private " + i, gender: i % 2 ? "female" : "male", email: i + "@test.invalid", phone: "555", age: 30, maritalStatus: "single", education: "College", job: "Test", profileCompletionStatus: "completed", status: "approved", createdAt: now });
      ids.push(id);
      await ctx.db.insert("applicantSessions", { registrationId: id, sessionHash: String(i), expiresAt: now + 86400000, createdAt: now });
    }
    const eventId = await ctx.db.insert("events", { title: "Test", eventCode: "manual-admin", eventMonth: "2026-12", series: "test", location: "Test", startsAt: now, endsAt: now, status: "completed", maleCapacity: 3, femaleCapacity: 3, createdAt: now, updatedAt: now });
    async function pair(male: number, female: number): Promise<{male: number; female: number; matchId?: Id<"matches">; interestId?: Id<"interests">; flowId?: Id<"interestFlows">}> {
      if (mode === "matchmaker") return { male, female, matchId: await ctx.db.insert("matches", { maleRegistrationId: ids[male], femaleRegistrationId: ids[female], interestType: "admin_suggested", status: "reviewing", matchmakerPresentedAt: now, createdAt: now, updatedAt: now }) };
      const fromRegistrationId = ids[mode === "female" ? female : male], toRegistrationId = ids[mode === "female" ? male : female];
      const interestId = await ctx.db.insert("interests", { fromRegistrationId, toRegistrationId, eventId, source: "admin_entered", status: "active", visibility: mode === "female" ? "internal_only" : "admin_actionable", ...(mode === "female" ? {femaleWorkflow: {state: "awaiting_sister_confirmation" as const, brotherAcceptedAt: now, reviewTokenHash: "a".repeat(64), reviewExpiresAt: now + 86400000}} : {}), createdAt: now, updatedAt: now });
      const flowId = await ctx.db.insert("interestFlows", { interestId, fromRegistrationId, toRegistrationId, flowStatus: "awaiting_final_approvals", recipientDecision: "accepted", requesterFinalApproval: "pending", recipientFinalApproval: "pending", photoDecision: "pending", bioVisibleAt: now, createdAt: now, updatedAt: now });
      return { male, female, interestId, flowId };
    }
    return { ids, eventId, pairs: [await pair(0, 1), await pair(0, 3), await pair(2, 1)] };
  });
  const approve = (who: number, index = 0, acknowledged = true) => {
    const p = data.pairs[index], args = { sessionHash: String(who), confirmationAcknowledged: acknowledged };
    if (mode === "matchmaker") return t.mutation(api.matchmakerMatching.approve, {...args, matchId: p.matchId!});
    if (mode === "female") return who === p.male
      ? t.mutation(api.femaleInterestWorkflow.brotherFinal, {...args, interestId: p.interestId!, approved: true})
      : t.mutation(api.femaleInterestWorkflow.confirm, {...args, interestId: p.interestId!, confirmed: true});
    return t.mutation(api.applicantInterests.giveFinalApproval, {...args, interestId: p.interestId!, approved: true});
  };
  const dashboard = async (who: number) => {
    if (mode === "matchmaker") return (await t.query(api.matchmakerMatching.getMine, {sessionHash: String(who)})).matches;
    if (mode === "female") return t.query(api.femaleInterestWorkflow.getDashboard, {sessionHash: String(who)});
    const d = await t.query(api.applicantInterests.getDashboard, {sessionHash: String(who)});
    return [...d.inbound, ...d.outbound, ...d.history];
  };
  return { t, ...data, approve, dashboard };
}

for (const mode of ["ordinary", "female", "matchmaker"] as const) {
  test.each([0, 1])(`${mode}: held owner can close; both people retain neutral receipts (%s)`, async who => {
    const f = await fixture(mode);
    await f.approve(who);
    await f.approve(1 - who, who === 0 ? 2 : 1);
    expect((await f.dashboard(who)).find(row => "_id" in row ? row._id === f.pairs[0].matchId : row.interestId === f.pairs[0].interestId)).toMatchObject({holdStatus: "held", canCloseCommitment: true});
    const args = {sessionHash: String(who), decisionNote: "Admin-only reason"};
    if (mode === "matchmaker") await f.t.mutation(api.matchmakerMatching.closeConnection, {...args, matchId: f.pairs[0].matchId!});
    else await f.t.mutation(api.applicantInterests.closeConnection, {...args, interestId: f.pairs[0].interestId!});
    expect(await f.t.run(ctx => commitment(ctx, f.ids[who]))).toBeNull();
    for (const viewer of [0, 1]) {
      const rows = await f.dashboard(viewer);
      const receipt = rows.find(row => "_id" in row ? row._id === f.pairs[0].matchId : row.interestId === f.pairs[0].interestId);
      expect(receipt).toMatchObject(mode === "matchmaker" ? {status: "closed", partner: null} : {ownDecision: "closed"});
      expect(JSON.stringify(receipt)).not.toContain("Admin-only reason");
    }
    expect(await f.t.run(ctx => ctx.db.query("eventInterestWithdrawals").take(10))).toHaveLength(0);
  });

  test.each([0, 1])(`${mode}: old approval flags still offer fresh confirmation (%s)`, async who => {
    const f = await fixture(mode), p = f.pairs[0];
    await f.t.run(async ctx => {
      if (mode === "matchmaker") await ctx.db.patch(p.matchId!, {maleMatchmakerApprovalAt: 1, femaleMatchmakerApprovalAt: 1});
      else await ctx.db.patch(p.flowId!, {requesterFinalApproval: "approved", recipientFinalApproval: "approved", requesterFinalApprovalAt: 1, recipientFinalApprovalAt: 1});
    });
    const rows = await f.dashboard(who);
    expect(rows.find(row => "_id" in row ? row._id === p.matchId : row.interestId === p.interestId)).toMatchObject(mode === "matchmaker" ? {myApproval: false, canApprove: true, canWithdraw: true} : mode === "female" ? {ownDecision: "pending", ownActionStage: "final"} : {ownFinalApproval: "pending", canFinalApprove: true});
    await f.approve(who);
    expect(await f.t.run(ctx => commitment(ctx, f.ids[who]))).not.toBeNull();
    if (mode !== "matchmaker") expect((await f.t.run(ctx => ctx.db.get(p.interestId!)))?.matchId).toBeUndefined();
  });
}

test.each([0, 1])("new interests persist a hold until explicit reopening (%s)", async who => {
  const f = await fixture("ordinary");
  await f.approve(who);
  const created = await f.t.run(ctx => createInterestWithRules(ctx, {fromRegistrationId: f.ids[who === 0 ? 0 : 4], toRegistrationId: f.ids[who === 0 ? 5 : 1], eventId: f.eventId, source: "admin_entered"}));
  expect((await f.t.run(ctx => ctx.db.get(created.interestId)))?.finalHoldAt).toBeTypeOf("number");
  await f.t.mutation(api.applicantInterests.closeConnection, {sessionHash: String(who), interestId: f.pairs[0].interestId!, decisionNote: "Private"});
  expect(await f.t.run(async ctx => holdStatus(ctx, (await ctx.db.get(created.interestId))!))).toBe("reopen_available");
  await expect(f.t.mutation(api.applicantInterests.respondToInbound, {sessionHash: String(who === 0 ? 5 : 1), interestId: created.interestId, decision: "accept"})).rejects.toThrow();
  await f.t.mutation(api.applicantInterests.reopenHeldConnection, {sessionHash: String(who), interestId: created.interestId});
  expect(await f.t.run(async ctx => holdStatus(ctx, (await ctx.db.get(created.interestId))!))).toBeNull();
});

for (const mode of ["ordinary", "female"] as const) test.each([0, 1])(`${mode}: pre-warning explicit finals require reservation and fresh consent (%s)`, async who => {
  const f = await fixture(mode), p = f.pairs[0];
  const requester = mode === "female" ? who === 1 : who === 0;
  await f.t.run(async ctx => {
    await ctx.db.patch(p.flowId!, requester ? {requesterFinalApproval: "approved", requesterFinalApprovalAt: 1, requesterExplicitFinalAt: 1} : {recipientFinalApproval: "approved", recipientFinalApprovalAt: 1, recipientExplicitFinalAt: 1});
    await ctx.db.insert("interestFlowEvents", {interestId:p.interestId!,interestFlowId:p.flowId!,actor:"applicant",actorRegistrationId:f.ids[who],eventType:"explicit_final_approval_given",createdAt:1});
  });
  const rows = await f.dashboard(who);
  expect(rows.find(row => "interestId" in row && row.interestId === p.interestId)).toMatchObject(mode === "female" ? {ownDecision:"pending",ownActionStage:"final",approvalNote:null} : {ownFinalApproval:"pending",canFinalApprove:true,approvalNote:null});
  expect(await f.t.run(ctx => finalParticipants(ctx, p.interestId!, f.ids[who]))).toMatchObject({interest:{_id:p.interestId}});
  await f.approve(1 - who);
  expect((await f.t.run(ctx => ctx.db.get(p.interestId!)))?.matchId).toBeUndefined();
  expect(await f.t.run(ctx => commitment(ctx, f.ids[who]))).toBeNull();
  await expect(f.approve(who, 0, false)).rejects.toThrow("acknowledgement");
  await f.approve(who);
  const state = await f.t.run(async ctx => ({person:await ctx.db.get(f.ids[who]),flow:await ctx.db.get(p.flowId!),interest:await ctx.db.get(p.interestId!),events:await ctx.db.query("interestFlowEvents").withIndex("by_interestId",q=>q.eq("interestId",p.interestId!)).take(100)}));
  expect(state.interest?.matchId).toBeDefined();
  const finalAt = requester ? state.flow?.requesterExplicitFinalAt : state.flow?.recipientExplicitFinalAt;
  expect(finalAt).toBe(state.person?.finalCommitmentAt);
  expect(finalAt).toBeGreaterThan(1);
  expect(state.events).toContainEqual(expect.objectContaining({eventType:"explicit_final_approval_given",createdAt:1}));
  const alternative = f.pairs[who === 0 ? 1 : 2];
  expect(await f.t.run(async ctx => holdStatus(ctx, (await ctx.db.get(alternative.interestId!))!))).toBe("held");
  await f.approve(who, 0, false);
  expect((await f.t.run(ctx => ctx.db.get(f.ids[who])))?.finalCommitmentAt).toBe(finalAt);
});

for (const mode of ["ordinary", "female", "matchmaker"] as const) for (const owner of [true, false]) test.each([0, 1])(`${mode}: ${owner ? "owner" : "recipient"} reservation permanently revokes standalone shares (%s)`, async who => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "test-admin");
  const f = await fixture(mode);
  const other = f.ids[who === 0 ? 5 : 4];
  const ownerRegistrationId = owner ? f.ids[who] : other, recipientRegistrationId = owner ? other : f.ids[who];
  const storageId = await f.t.run(async ctx => {
    const id = await ctx.storage.store(new Blob(["synthetic-photo"], {type:"image/png"}));
    await ctx.db.patch(ownerRegistrationId, {photoSharingPermission:"yes",imageStorageIds:[id]});
    return id;
  });
  const args = {adminSecret:"test-admin",ownerRegistrationId,recipientRegistrationId,includeImages:true};
  const shareId = await f.t.mutation(api.profileShares.create, {...args,shareToken:"old"});
  expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"old"})).not.toBeNull();
  await f.approve(who);
  expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"old"})).toBeNull();
  if (mode === "matchmaker") await f.t.mutation(api.matchmakerMatching.closeConnection,{sessionHash:String(who),matchId:f.pairs[0].matchId!,decisionNote:"Private"});
  else await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:String(who),interestId:f.pairs[0].interestId!,decisionNote:"Private"});
  expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"old"})).toBeNull();
  expect(await f.t.query(api.profileShares.resolvePhoto,{adminSecret:"test-admin",shareToken:"old",photo:connectionPhotoSelector({shareToken:"old"},storageId)})).toBeNull();
  await expect(f.t.mutation(api.profileShares.markViewed,{shareToken:"old"})).rejects.toThrow();
  expect((await f.t.run(ctx=>ctx.db.get(shareId)))?.revokedAt).toBeTypeOf("number");
  await f.t.mutation(api.profileShares.create,{...args,shareToken:"fresh"});
  expect(await f.t.query(api.profileShares.getByShareToken,{shareToken:"fresh"})).not.toBeNull();
  expect(await f.t.query(api.profileShares.resolvePhoto,{adminSecret:"test-admin",shareToken:"fresh",photo:connectionPhotoSelector({shareToken:"fresh"},storageId)})).toBeTruthy();
});

for(const mode of ["ordinary","female","matchmaker"] as const) test.each([0,1])(`${mode}: reopening rejects a reservation on the same held connection (%s)`,async owner=>{
 const f=await fixture(mode),p=f.pairs[0],other=1-owner,alt=owner===0?2:1;
 await f.approve(owner); await f.approve(other,alt);
 if(mode==="matchmaker")await f.t.mutation(api.matchmakerMatching.closeConnection,{sessionHash:String(other),matchId:f.pairs[alt].matchId!,decisionNote:"Private"});
 else await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:String(other),interestId:f.pairs[alt].interestId!,decisionNote:"Private"});
 const row=(await f.dashboard(other)).find(r=>"_id" in r?r._id===p.matchId:r.interestId===p.interestId);
 expect(row).toMatchObject({holdStatus:"held"});
 const before=await f.t.run(async ctx=>({people:await Promise.all(f.ids.map(id=>ctx.db.get(id))),flows:await ctx.db.query("interestFlows").collect(),matches:await ctx.db.query("matches").collect(),interests:await ctx.db.query("interests").collect()}));
 if(mode==="matchmaker")await expect(f.t.mutation(api.matchmakerMatching.reopenHeldConnection,{sessionHash:String(other),matchId:p.matchId!})).rejects.toThrow("unavailable");
 else await expect(f.t.mutation(api.applicantInterests.reopenHeldConnection,{sessionHash:String(other),interestId:p.interestId!})).rejects.toThrow("unavailable");
 expect(await f.t.run(async ctx=>({people:await Promise.all(f.ids.map(id=>ctx.db.get(id))),flows:await ctx.db.query("interestFlows").collect(),matches:await ctx.db.query("matches").collect(),interests:await ctx.db.query("interests").collect()}))).toEqual(before);
 expect(await f.t.run(ctx=>commitment(ctx,f.ids[owner]))).not.toBeNull();
});

for(const mode of ["ordinary","female","matchmaker"] as const) test.each([0,1])(`${mode}: every first contact release requires fresh bilateral consent (%s first)`,async first=>{
 vi.stubEnv("ATTENDANCE_ADMIN_SECRET","test-admin");
 const f=await fixture(mode),p=f.pairs[0];
 const matchId=await f.t.run(async ctx=>{
  if(mode==="matchmaker") {await ctx.db.patch(p.matchId!,{maleMatchmakerApprovalAt:1,femaleMatchmakerApprovalAt:1});return p.matchId!;}
  const id=await ctx.db.insert("matches",{maleRegistrationId:f.ids[0],femaleRegistrationId:f.ids[1],interestId:p.interestId!,interestType:"mutual_interest",status:"reviewing",contactGate:"pending_admin_approval",createdAt:1,updatedAt:1});
  const interest=(await ctx.db.get(p.interestId!))!;
  await ctx.db.patch(p.interestId!,{matchId:id,status:"converted_to_match",...(interest.femaleWorkflow?{femaleWorkflow:{...interest.femaleWorkflow,state:first===0?"contacts_released":"pending_admin_approval",reviewExpiresAt:0}}:{})});
  await ctx.db.patch(p.flowId!,{requesterFinalApproval:"approved",recipientFinalApproval:"approved",requesterFinalApprovalAt:1,recipientFinalApprovalAt:1,requesterExplicitFinalAt:1,recipientExplicitFinalAt:1,...(first===0?{contactSharedAt:1,flowStatus:"contact_shared" as const}:{})});
  return id;
 });
 const release=()=>f.t.mutation(api.matches.updateStatus,{adminSecret:"test-admin",id:matchId,status:"contact_shared"});
 await expect(release()).rejects.toThrow(/final approval/);
 if(mode==="female") {
  await expect(f.t.mutation(api.femaleInterestWorkflow.releaseContacts,{adminSecret:"test-admin",interestId:p.interestId!})).rejects.toThrow(/final approval/);
  await f.t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:"test-admin",interestId:p.interestId!,reviewTokenHash:"b".repeat(64)});
  expect((await f.t.query(api.femaleInterestWorkflow.getReviewAccess,{sessionHash:"0",interestId:p.interestId!,reviewTokenHash:"b".repeat(64)})).ownActionStage).toBe("final");
 }
 await expect(f.approve(first,0,false)).rejects.toThrow("acknowledgement");
 await f.approve(first);
 await expect(release()).rejects.toThrow(/final approval/);
 if(mode==="female")await expect(f.t.mutation(api.femaleInterestWorkflow.releaseContacts,{adminSecret:"test-admin",interestId:p.interestId!})).rejects.toThrow(/final approval/);
 expect((await f.t.run(ctx=>ctx.db.get(matchId)))?.adminReleasedAt).toBeUndefined();
 await f.approve(1-first);
 if(mode==="female")await f.t.mutation(api.femaleInterestWorkflow.releaseContacts,{adminSecret:"test-admin",interestId:p.interestId!});
 else if(mode==="matchmaker")await f.t.mutation(api.matchmakerMatching.releaseContacts,{adminSecret:"test-admin",matchId});
 else await release();
 expect(await f.t.run(ctx=>ctx.db.get(matchId))).toMatchObject({contactGate:"contacts_released"});
 const releasedAt=(await f.t.run(ctx=>ctx.db.get(matchId)))?.adminReleasedAt;
 await release();
 expect((await f.t.run(ctx=>ctx.db.get(matchId)))?.adminReleasedAt).toBe(releasedAt);
});

test.each([0,1])("legacy matchmaker timestamp replacement is audited once without inventing reopening (%s)",async who=>{
 vi.stubEnv("ATTENDANCE_ADMIN_SECRET","test-admin");
 const f=await fixture("matchmaker"),id=f.pairs[0].matchId!;
 await f.t.run(ctx=>ctx.db.patch(id,who===0?{maleMatchmakerApprovalAt:1}:{femaleMatchmakerApprovalAt:1}));
 await f.approve(who); await f.approve(who,0,false);
 const row=await f.t.run(ctx=>ctx.db.get(id));
 expect(row?.matchmakerApprovalHistory).toEqual([{actorRegistrationId:f.ids[who],previousApprovalAt:1,confirmedAt:who===0?row!.maleMatchmakerApprovalAt:row!.femaleMatchmakerApprovalAt}]);
 expect(row?.matchmakerConsentHistory).toBeUndefined();
 const admin=await f.t.query(api.matches.getAll,{adminSecret:"test-admin"});
 expect(admin.find(m=>m._id===id)?.matchmakerApprovalHistory).toEqual(row?.matchmakerApprovalHistory);
 expect(JSON.stringify(await f.dashboard(who))).not.toContain("previousApprovalAt");
});

for(const mode of ["ordinary","female"] as const)test.each([0,1])(`${mode}: paused unreleased connection keeps its reason-required exit (%s)`,async owner=>{
 vi.stubEnv("ATTENDANCE_ADMIN_SECRET","test-admin");
 const f=await fixture(mode),p=f.pairs[0];await f.approve(0);await f.approve(1);
 const matchId=(await f.t.run(ctx=>ctx.db.get(p.interestId!)))!.matchId!;
 await f.t.mutation(api.matches.updateStatus,{adminSecret:"test-admin",id:matchId,status:"paused"});
 expect(await f.t.run(ctx=>commitment(ctx,f.ids[owner]))).toMatchObject({interestId:p.interestId});
 await expect(f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:String(owner),interestId:p.interestId!})).rejects.toThrow("reason");
 expect((await f.t.run(ctx=>ctx.db.get(matchId)))?.status).toBe("paused");
 await f.t.mutation(api.applicantInterests.closeConnection,{sessionHash:String(owner),interestId:p.interestId!,decisionNote:"Private paused closure"});
 expect((await f.t.run(ctx=>ctx.db.get(matchId)))?.status).toBe("closed");
 expect(await f.t.run(ctx=>commitment(ctx,f.ids[owner]))).toBeNull();
 expect(await f.t.run(ctx=>ctx.db.query("eventInterestWithdrawals").collect())).toEqual([]);
 expect((await f.t.run(ctx=>ctx.db.get(p.interestId!)))?.slotReturnedAt).toBeUndefined();
});

test.each([0,1])("paused held matchmaker introduction reopens before separate resume (%s)",async who=>{
 vi.stubEnv("ATTENDANCE_ADMIN_SECRET","test-admin");
 const f=await fixture("matchmaker"),chosen=f.pairs[0].matchId!,other=f.pairs[who===0?1:2].matchId!;
 await f.t.run(ctx=>ctx.db.patch(chosen,{maleMatchmakerApprovalAt:1,femaleMatchmakerApprovalAt:2}));
 await f.t.mutation(api.matches.updateStatus,{adminSecret:"test-admin",id:chosen,status:"paused"});
 await f.approve(who,who===0?1:2);
 await expect(f.t.mutation(api.matchmakerMatching.reopenHeldConnection,{sessionHash:String(who),matchId:chosen})).rejects.toThrow();
 await f.t.mutation(api.matchmakerMatching.closeConnection,{sessionHash:String(who),matchId:other,decisionNote:"Private competitor closure"});
 await expect(f.t.mutation(api.matches.resume,{adminSecret:"test-admin",id:chosen})).rejects.toThrow("hold");
 expect((await f.dashboard(who)).find(r=>"_id" in r&&r._id===chosen)).toMatchObject({holdStatus:"reopen_available"});
 await f.t.mutation(api.matchmakerMatching.reopenHeldConnection,{sessionHash:String(who),matchId:chosen});
 const row=await f.t.run(ctx=>ctx.db.get(chosen));
 expect(row?.status).toBe("paused");expect(row?.finalHoldAt).toBeUndefined();expect(row?.maleMatchmakerApprovalAt).toBeUndefined();expect(row?.femaleMatchmakerApprovalAt).toBeUndefined();
 expect(row?.matchmakerConsentHistory).toEqual([{maleApprovalAt:1,femaleApprovalAt:2,reopenedBy:f.ids[who],reopenedAt:expect.any(Number)}]);
 await expect(f.approve(who)).rejects.toThrow();
 await f.t.mutation(api.matches.resume,{adminSecret:"test-admin",id:chosen});
 await f.approve(who);
 await expect(f.t.mutation(api.matchmakerMatching.releaseContacts,{adminSecret:"test-admin",matchId:chosen})).rejects.toThrow("final approval");
 await f.approve(1-who);
 await f.t.mutation(api.matchmakerMatching.releaseContacts,{adminSecret:"test-admin",matchId:chosen});
});
