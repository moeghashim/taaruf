import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";

import { convexTest } from "convex-test";
import type { Id, Doc } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const workflowAdmin = "workflow-synthetic-admin";
const reviewHash = "a".repeat(64);
async function publicWorld() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const now = Date.now();
    const event = await ctx.db.insert("events", { title: "Synthetic", eventCode: "synthetic", eventMonth: "2026-11", series: "1plus1_match", location: "Test", startsAt: now - 3600000, endsAt: now - 1800000, status: "completed", maleCapacity: 10, femaleCapacity: 10, interestSubmissionsEnabled: true, interestSubmissionClosesAt: now + 3600000, createdAt: now, updatedAt: now });
    const people = [];
    for (const [index, gender] of ["male", "female", "male", "female"].entries()) {
      const name = ["Brother Alpha", "Sister Private", "Brother Beta", "Other Sister"][index];
      const id = await ctx.db.insert("registrations", { name, publicApplicantNumber: index + 1, gender: gender as "male" | "female", age: 30, maritalStatus: "single", education: "College", job: "Engineer", email: `person${index}@example.invalid`, phone: `555010${index}`, status: "approved", profileCompletionStatus: "completed", createdAt: now });
      people.push(id);
      await ctx.db.insert("applicantSessions", { registrationId: id, sessionHash: `session-${index}`, createdAt: now, expiresAt: now + 86400000 });
      await ctx.db.insert("eventRegistrations", { eventId: event, registrationId: id, gender: gender as "male" | "female", registrationStatus: "approved", confirmationStatus: "confirmed", attendanceStatus: "attended", eligibilityStatus: "approved_member", createdAt: now, updatedAt: now });
      await ctx.db.insert("eventAttendees", { eventId: event, registrationId: id, addedAt: now });
    }
    return { event, people };
  });
  async function submit(source: Doc<"interests">["source"], from = 0, to = 1) {
    if (source === "platform_submission") return (await t.mutation(api.applicantInterests.submitInterestNumber, { sessionHash: `session-${from}`, expectedEventId: ids.event, applicantNumber: to + 1, applicantName: to === 1 || to === 3 ? (to === 1 ? "Sister" : "Other") : "Brother", photoConsent: "no" })).interestId;
    return await t.mutation(api.interests.create, { adminSecret: workflowAdmin, fromRegistrationId: ids.people[from], toRegistrationId: ids.people[to], eventId: ids.event, source });
  }
  async function open(interestId: Id<"interests">, femaleOrigin = false, recipient = 1) {
    if (femaleOrigin) {
      await t.mutation(api.femaleInterestWorkflow.createReview, { adminSecret: workflowAdmin, interestId, reviewTokenHash: reviewHash });
      const reviews = await t.query(api.femaleInterestWorkflow.getDashboard, { sessionHash: "session-0" });
      if (!reviews.some(row => row.interestId === interestId)) throw new Error("Review discovery failed");
      await t.query(api.femaleInterestWorkflow.getReviewAccess, { sessionHash: "session-0", interestId });
    } else {
      const dashboard = await t.query(api.applicantInterests.getDashboard, { sessionHash: `session-${recipient}` });
      if (!dashboard.inbound.some(row => row.interestId === interestId)) throw new Error("Inbound discovery failed");
      await t.mutation(api.applicantInterests.respondToInbound, { sessionHash: `session-${recipient}`, interestId, decision: "accept" });
    }
  }
  async function approve(interestId: Id<"interests">, person: number) {
    return await t.mutation(api.applicantInterests.giveFinalApproval, {confirmationAcknowledged: true,  adminSecret: workflowAdmin, sessionHash: `session-${person}`, interestId, approved: true });
  }
  return { t, ...ids, submit, open, approve };
}

beforeEach(() => vi.stubEnv("ATTENDANCE_ADMIN_SECRET", workflowAdmin));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const privateText = "PRIVATE_REASON_7544 <script>alert(1)</script>";
const request = (suffix: string) => ({decisionNote: "  " + privateText + "  ", decisionRequestId: "synthetic-request-" + suffix});
for (const direction of ["male_initial", "male_final_brother", "male_final_sister", "female_initial", "female_final_brother", "female_final_sister"] as const) test("private decline atomic/history/privacy/retry " + direction, async () => {
 const w = await publicWorld(), female = direction.startsWith("female"), initial = direction.endsWith("initial");
 const interestId = await w.submit("platform_submission", female ? 1 : 0, female ? 0 : 1);
 if (female) { await w.open(interestId, true); if (!initial) await w.t.mutation(api.femaleInterestWorkflow.respond, {sessionHash:"session-0",interestId,decision:"accept"}); }
 else if (!initial) await w.open(interestId);
 const actor = initial ? (female ? 0 : 1) : direction.endsWith("brother") ? 0 : 1;
 const notes = request(direction);
 const decline = (input: {decisionNote?: string; decisionRequestId?: string} = notes) => female ? initial ? w.t.mutation(api.femaleInterestWorkflow.respond,{sessionHash:"session-0",interestId,reviewTokenHash:reviewHash,decision:"decline",...input}) : actor === 0 ? w.t.mutation(api.femaleInterestWorkflow.brotherFinal,{confirmationAcknowledged: true, sessionHash:"session-0",interestId,approved:false,...input}) : w.t.mutation(api.femaleInterestWorkflow.confirm,{confirmationAcknowledged: true, sessionHash:"session-1",interestId,confirmed:false,...input}) : initial ? w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",...input}) : w.t.mutation(api.applicantInterests.giveFinalApproval,{confirmationAcknowledged: true, sessionHash:"session-"+actor,interestId,approved:false,...input});
 for (const decisionNote of [undefined, "", " \n "]) {
  await expect(decline({decisionNote})).rejects.toThrow("A private reason is required");
  expect((await w.t.run(ctx => ctx.db.get(interestId)))?.status).not.toBe("declined");
  expect(await w.t.run(ctx => ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 }
 await decline(); await decline();
 const history = await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,interestId});
 expect(history).toHaveLength(1);expect(history[0]).toMatchObject({note:privateText,action:"decline",stage:initial?"initial":"final",authorRegistrationId:w.people[actor]});
 for(const adminSecret of [undefined,"wrong"]) await expect(w.t.query(api.privateDecisionNotes.forSelection,{interestId,adminSecret})).rejects.toThrow("Unauthorized");
 for(const sessionHash of ["session-0","session-1","session-2"]) {
  expect(JSON.stringify(await w.t.query(api.applicantInterests.getDashboard,{sessionHash}))).not.toContain(privateText);
  expect(JSON.stringify(await w.t.query(api.femaleInterestWorkflow.getDashboard,{sessionHash}))).not.toContain(privateText);
 }
 const generic = await w.t.run(async ctx => ({interest:await ctx.db.get(interestId),flow:await ctx.db.query("interestFlows").collect(),events:await ctx.db.query("interestFlowEvents").collect(),outbox:await ctx.db.query("femaleWorkflowDeliveries").collect()}));
 expect(JSON.stringify(generic)).not.toContain(privateText);
});
test("required reason, excessive text atomic rejection and cross-account write denial",async()=>{
 const w=await publicWorld(),interestId=await w.submit("platform_submission");
 await expect(w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-2",interestId,decision:"decline",...request("cross-account")})).rejects.toThrow();
 await expect(w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",decisionNote:"x".repeat(2001)})).rejects.toThrow("2000");
 expect((await w.t.run(ctx=>ctx.db.get(interestId)))?.status).not.toBe("declined");
 expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 await expect(w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",decisionNote:"  ",decisionRequestId:"blank-synthetic-request"})).rejects.toThrow("A private reason is required");
 expect(await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,interestId})).toEqual([]);
 expect((await w.t.run(ctx=>ctx.db.get(interestId)))?.status).not.toBe("declined");
 await w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",decisionNote:"A reason without a request ID"});
 expect(await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,interestId})).toHaveLength(1);
});
for(const actor of [0,1]) test("repeated pause/resume and close preserve private history for both selections actor"+actor,async()=>{
 const w=await publicWorld(),interestId=await w.submit("platform_submission");await w.open(interestId);await w.approve(interestId,0);await w.approve(interestId,1);
 const matchId=(await w.t.run(ctx=>ctx.db.get(interestId)))!.matchId!;
 await w.t.mutation(api.matches.updateStatus,{adminSecret:workflowAdmin,id:matchId,status:"contact_shared"});
 for(const iteration of [1,2]){const args={sessionHash:"session-"+actor,interestId,paused:true,...request("pause-"+iteration)};await w.t.mutation(api.matches.setPausedForApplicant,args);await w.t.mutation(api.matches.setPausedForApplicant,args);await w.t.mutation(api.matches.setPausedForApplicant,{sessionHash:"session-"+actor,interestId,paused:false});}
 const close={sessionHash:"session-"+actor,interestId,...request("close")};await w.t.mutation(api.applicantInterests.closeConnection,close);await w.t.mutation(api.applicantInterests.closeConnection,close);
 const a=await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,interestId}),b=await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,matchId});
 expect(a).toHaveLength(3);expect(b).toEqual(a);expect(a.filter(x=>x.action==="pause")).toHaveLength(2);expect((await w.t.run(ctx=>ctx.db.get(matchId)))?.status).toBe("closed");
});

async function releasedWorld(femaleOrigin = false) {
 const w = await publicWorld();
 const interestId = await w.submit("platform_submission", femaleOrigin ? 1 : 0, femaleOrigin ? 0 : 1);
 await w.open(interestId, femaleOrigin);
 if (femaleOrigin) {
  await w.t.mutation(api.femaleInterestWorkflow.respond, { sessionHash: "session-0", interestId, decision: "accept" });
  await w.t.mutation(api.femaleInterestWorkflow.brotherFinal, {confirmationAcknowledged: true,  sessionHash: "session-0", interestId, approved: true });
  await w.t.mutation(api.femaleInterestWorkflow.confirm, {confirmationAcknowledged: true,  sessionHash: "session-1", interestId, confirmed: true });
 } else {
  await w.approve(interestId, 0);
  await w.approve(interestId, 1);
 }
 const matchId = (await w.t.run(ctx => ctx.db.get(interestId)))!.matchId!;
 await w.t.mutation(api.matches.updateStatus, { adminSecret: workflowAdmin, id: matchId, status: "contact_shared" });
 return { ...w, interestId, matchId };
}

async function pauseState(w: Awaited<ReturnType<typeof releasedWorld>>) {
 return await w.t.run(async ctx => ({
  match: await ctx.db.get(w.matchId),
  interests: await ctx.db.query("interests").collect(),
  flows: await ctx.db.query("interestFlows").collect(),
  events: await ctx.db.query("interestFlowEvents").collect(),
  people: await ctx.db.query("registrations").collect(),
  notes: await ctx.db.query("privateDecisionNotes").collect(),
 }));
}

for (const femaleOrigin of [false, true]) for (const actor of [0, 1]) test(`pause and close require a reason without mutating state: femaleOrigin=${femaleOrigin}, actor=${actor}`, async () => {
 const w = await releasedWorld(femaleOrigin);
 const before = await pauseState(w);
 for (const decisionNote of [undefined, "", " \n ", "x".repeat(2001)]) {
  const args = {sessionHash:`session-${actor}`,interestId:w.interestId,decisionNote};
  await expect(w.t.mutation(api.matches.setPausedForApplicant,{...args,paused:true})).rejects.toThrow();
  await expect(w.t.mutation(api.applicantInterests.closeConnection,args)).rejects.toThrow();
  expect(await pauseState(w)).toEqual(before);
 }
 await w.t.mutation(api.matches.setPausedForApplicant,{sessionHash:`session-${actor}`,interestId:w.interestId,paused:true,decisionNote:" Pause reason "});
 const paused = await pauseState(w);
 for (const decisionNote of [undefined,""," \n "]) {
  await expect(w.t.mutation(api.matches.setPausedForApplicant,{sessionHash:`session-${actor}`,interestId:w.interestId,paused:true,decisionNote})).rejects.toThrow("A private reason is required");
  expect(await pauseState(w)).toEqual(paused);
 }
 await w.t.mutation(api.matches.setPausedForApplicant,{sessionHash:`session-${actor}`,interestId:w.interestId,paused:false});
 expect((await pauseState(w)).match?.status).toBe("contact_shared");
 await w.t.mutation(api.applicantInterests.closeConnection,{sessionHash:`session-${actor}`,interestId:w.interestId,decisionNote:" Close reason "});
 const history = await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,interestId:w.interestId});
 expect(history.map(row=>row.note).sort()).toEqual(["Close reason","Pause reason"]);
});

for (const femaleOrigin of [false,true]) test("withdrawal needs no reason or private history: femaleOrigin="+femaleOrigin,async()=>{
 const w=await publicWorld();
 const interestId=await w.submit("platform_submission",femaleOrigin?1:0,femaleOrigin?0:1);
 const args={sessionHash:`session-${femaleOrigin?1:0}`,interestId};
 const withReason={...args,decisionNote:"Withdrawal must not store this",decisionRequestId:"synthetic-withdrawal-request"};
 await expect(w.t.mutation(api.applicantInterests.withdrawOutbound,withReason)).rejects.toThrow();
 expect((await w.t.run(ctx=>ctx.db.get(interestId)))?.status).not.toBe("withdrawn");
 expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 await w.t.mutation(api.applicantInterests.withdrawOutbound,args);
 const withdrawn=await w.t.run(ctx=>ctx.db.get(interestId));
 expect(withdrawn?.status).toBe("withdrawn");
 await w.t.mutation(api.applicantInterests.withdrawOutbound,args);
 expect(await w.t.run(ctx=>ctx.db.get(interestId))).toEqual(withdrawn);
 expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
});

for (const femaleOrigin of [false, true]) for (const actor of [0, 1]) for (const alreadyPaused of [false, true]) test(`accepted pause survives resume and closure without replaying: femaleOrigin=${femaleOrigin}, actor=${actor}, alreadyPaused=${alreadyPaused}`, async () => {
 const w = await releasedWorld(femaleOrigin);
 const pause = { sessionHash: `session-${actor}`, interestId: w.interestId, paused: true, ...request("lost-noop") };
 if (alreadyPaused) await w.t.mutation(api.matches.setPausedForApplicant, { sessionHash: `session-${1 - actor}`, interestId: w.interestId, paused: true, decisionNote: "Counterpart reason" });
 await w.t.mutation(api.matches.setPausedForApplicant, pause);
 const receipts = await w.t.run(ctx => ctx.db.query("privateDecisionNotes").collect());
 expect(receipts).toHaveLength(alreadyPaused ? 2 : 1);
 const receipt = receipts.find(row => row.requestId === pause.decisionRequestId)!;
 expect(receipt).toMatchObject({ authorRegistrationId: w.people[actor], interestId: w.interestId, matchId: w.matchId, action: "pause", requestId: pause.decisionRequestId });
 expect(receipt.note).toBe(privateText);
 await w.t.mutation(api.matches.setPausedForApplicant, { sessionHash: `session-${actor}`, interestId: w.interestId, paused: false });
 const resumed = await pauseState(w);
 expect(resumed.match?.status).toBe("contact_shared");
 await w.t.mutation(api.matches.setPausedForApplicant, pause);
 expect(await pauseState(w)).toEqual(resumed);
 await w.t.mutation(api.applicantInterests.closeConnection, { sessionHash: `session-${actor}`, interestId: w.interestId, decisionNote: "Closing reason" });
 const closed = await pauseState(w);
 expect(closed.match?.status).toBe("closed");
 await w.t.mutation(api.matches.setPausedForApplicant, pause);
 expect(await pauseState(w)).toEqual(closed);
 await expect(w.t.mutation(api.matches.setPausedForApplicant, { ...pause, decisionRequestId: "fresh-after-closure" })).rejects.toThrow();
 await expect(w.t.mutation(api.matches.setPausedForApplicant, { ...pause, sessionHash: `session-${1 - actor}` })).rejects.toThrow();
 await expect(w.t.mutation(api.matches.setPausedForApplicant, { ...pause, decisionNote: "Changed reason" })).rejects.toThrow("Decision request already used");
 expect(await pauseState(w)).toEqual(closed);
});

for (const invalid of ["unknown_session", "expired_session", "revoked_session", "outsider", "other_interest", "other_match", "payload", "request_id", "reset"] as const) test(`pause receipts do not authorize ${invalid}`, async () => {
 const w = await releasedWorld();
 const pause = { sessionHash: "session-0", interestId: w.interestId, paused: true, ...request("authorized-pause") };
 await w.t.mutation(api.matches.setPausedForApplicant, pause);
 await w.t.mutation(api.matches.setPausedForApplicant, { sessionHash: "session-0", interestId: w.interestId, paused: false });
 const retry = { ...pause };
 if (invalid === "unknown_session") retry.sessionHash = "unknown";
 if (invalid === "outsider") retry.sessionHash = "session-2";
 if (invalid === "payload") retry.decisionNote = "Different private reason";
 if (invalid === "request_id") retry.decisionRequestId = "invalid";
 if (invalid === "expired_session" || invalid === "revoked_session") await w.t.run(async ctx => {
  const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", "session-0")).unique();
  await ctx.db.patch(session!._id, invalid === "expired_session" ? { expiresAt: Date.now() - 1 } : { revokedAt: Date.now() });
 });
 if (invalid === "other_interest") retry.interestId = await w.t.run(ctx => ctx.db.insert("interests", { fromRegistrationId: w.people[0], toRegistrationId: w.people[3], eventId: w.event, source: "platform_submission", visibility: "admin_actionable", status: "active", createdAt: Date.now(), updatedAt: Date.now() }));
 if (invalid === "other_match") await w.t.run(async ctx => {
  const matchId = await ctx.db.insert("matches", { maleRegistrationId: w.people[0], femaleRegistrationId: w.people[1], interestId: w.interestId, status: "closed", interestType: "mutual_interest", createdAt: Date.now(), updatedAt: Date.now() });
  await ctx.db.patch(w.interestId, { matchId });
 });
 if (invalid === "reset") await w.t.run(ctx => ctx.db.patch(w.interestId, { testReset: { actor: "admin", reason: "synthetic", at: Date.now() } }));
 const before = await pauseState(w);
 await expect(w.t.mutation(api.matches.setPausedForApplicant, retry)).rejects.toThrow();
 expect(await pauseState(w)).toEqual(before);
});
