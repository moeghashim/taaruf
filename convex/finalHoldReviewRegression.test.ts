import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { createInterestWithRules } from "./interestRules";
import { commitment, holdStatus } from "./finalCommitment";
import type { Id } from "./_generated/dataModel";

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
  const approve = (who: number, index = 0) => {
    const p = data.pairs[index], args = { sessionHash: String(who), confirmationAcknowledged: true };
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
      expect(receipt).toMatchObject(mode === "matchmaker" ? {status: "closed"} : {ownDecision: "closed"});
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
