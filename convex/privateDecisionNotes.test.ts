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
    return await t.mutation(api.applicantInterests.giveFinalApproval, { adminSecret: workflowAdmin, sessionHash: `session-${person}`, interestId, approved: true });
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
 const decline = () => female ? initial ? w.t.mutation(api.femaleInterestWorkflow.respond,{sessionHash:"session-0",interestId,reviewTokenHash:reviewHash,decision:"decline",...notes}) : actor === 0 ? w.t.mutation(api.femaleInterestWorkflow.brotherFinal,{sessionHash:"session-0",interestId,approved:false,...notes}) : w.t.mutation(api.femaleInterestWorkflow.confirm,{sessionHash:"session-1",interestId,confirmed:false,...notes}) : initial ? w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",...notes}) : w.t.mutation(api.applicantInterests.giveFinalApproval,{sessionHash:"session-"+actor,interestId,approved:false,...notes});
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
test("optional blank, excessive text atomic rejection and cross-account write denial",async()=>{
 const w=await publicWorld(),interestId=await w.submit("platform_submission");
 await expect(w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-2",interestId,decision:"decline",...request("cross-account")})).rejects.toThrow();
 await expect(w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",decisionNote:"x".repeat(2001)})).rejects.toThrow("2000");
 expect((await w.t.run(ctx=>ctx.db.get(interestId)))?.status).not.toBe("declined");
 expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 await w.t.mutation(api.applicantInterests.respondToInbound,{sessionHash:"session-1",interestId,decision:"decline",decisionNote:"  ",decisionRequestId:"blank-synthetic-request"});
 expect(await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:workflowAdmin,interestId})).toEqual([]);
 expect((await w.t.run(ctx=>ctx.db.get(interestId)))?.status).toBe("declined");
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
