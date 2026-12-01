import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

beforeEach(() => vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "synthetic-close"));
afterEach(() => vi.unstubAllEnvs());

async function fixture(female = false, returnedSlot = false) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const base = { age: 30, maritalStatus: "single", education: "College", job: "Test", phone: "5550100", status: "approved" as const, paymentStatus: "paid" as const, amountPaid: 2500, createdAt: 1 };
    const male = await ctx.db.insert("registrations", { ...base, name: "M", gender: "male", email: "m@example.invalid" });
    const sister = await ctx.db.insert("registrations", { ...base, name: "F", gender: "female", email: "f@example.invalid" });
    const event = await ctx.db.insert("events", { title: "Synthetic", eventCode: "close", eventMonth: "2026-11", series: "test", location: "Test", startsAt: 1, endsAt: 2, status: "completed", maleCapacity: 10, femaleCapacity: 10, createdAt: 1, updatedAt: 1 });
    const fromRegistrationId = female ? sister : male, toRegistrationId = female ? male : sister;
    const interest = await ctx.db.insert("interests", { fromRegistrationId, toRegistrationId, eventId: event, source: "platform_submission", status: "active", visibility: "admin_actionable", adminStatus: "requested", notes: "Existing note", senderPhotoConsent: "yes", ...(returnedSlot ? {slotReturnedAt: 7} : {}), ...(female ? {femaleWorkflow: {state: "awaiting_sister_confirmation" as const, brotherAcceptedAt: 3, reviewTokenHash: "synthetic-hash", reviewExpiresAt: 99999}} : {}), createdAt: 1, updatedAt: 3 });
    const flow = await ctx.db.insert("interestFlows", { interestId: interest, fromRegistrationId, toRegistrationId, flowStatus: "awaiting_final_approvals", recipientDecision: "accepted", requesterFinalApproval: "approved", recipientFinalApproval: "pending", photoDecision: "approved", requesterExplicitFinalAt: 3, requesterFinalApprovalAt: 3, photoRequestedByRegistrationId: fromRegistrationId, photoRequestedAt: 2, photoDecisionAt: 3, photosVisibleAt: 3, bioVisibleAt: 2, keepOpenExpiresAt: 99999, createdAt: 1, updatedAt: 3 });
    await ctx.db.insert("interestFlowEvents", { interestId: interest, interestFlowId: flow, actor: "applicant", actorRegistrationId: fromRegistrationId, eventType: "explicit_final_approval_given", createdAt: 3 });
    await ctx.db.insert("eventInterestWithdrawals", { registrationId: fromRegistrationId, eventId: event, count: 2, updatedAt: 3 });
    await ctx.db.insert("profileShares", { ownerRegistrationId: fromRegistrationId, recipientRegistrationId: toRegistrationId, interestId: interest, includeImages: true, status: "shared", shareToken: "synthetic", createdAt: 1, updatedAt: 1 });
    return { interest, flow, male, sister };
  });
  const snapshot = () => t.run(async ctx => ({
    interests: await ctx.db.query("interests").collect(), flows: await ctx.db.query("interestFlows").collect(), history: await ctx.db.query("interestFlowEvents").collect(),
    people: await ctx.db.query("registrations").collect(), withdrawals: await ctx.db.query("eventInterestWithdrawals").collect(), shares: await ctx.db.query("profileShares").collect(), matches: await ctx.db.query("matches").collect(), jobs: await ctx.db.system.query("_scheduled_functions").collect(),
  }));
  const close = (notes?: string) => t.mutation(api.interests.updateStatus, { adminSecret: "synthetic-close", id: ids.interest, status: "closed", ...(notes === undefined ? {} : {notes}) });
  return { t, ...ids, snapshot, close };
}

for (const female of [false, true]) for (const returnedSlot of [false, true]) {
  test("close synchronizes ordinary/female=" + female + " returnedSlot=" + returnedSlot + " without changing consent, quota or finances", async () => {
    const w = await fixture(female, returnedSlot), before = await w.snapshot();
    expect(await w.close("  Administrative review  ")).toBe(w.interest);
    const after = await w.snapshot();
    expect(after.interests[0]).toEqual({ ...before.interests[0], status: "closed", notes: "  Administrative review  ", updatedAt: expect.any(Number), ...(female ? { femaleWorkflow: {...before.interests[0].femaleWorkflow, state: "revoked"} } : {}) });
    const reason = "Administrative closure (not a participant decision). Reason: Administrative review";
    expect(after.flows[0]).toEqual({ ...before.flows[0], flowStatus: "closed", closedReason: reason, updatedAt: expect.any(Number) });
    expect(after.history).toHaveLength(2);
    expect(after.history[0]).toEqual(before.history[0]);
    expect(after.history[1]).toMatchObject({ actor: "admin", eventType: "admin_closed", message: reason, interestId: w.interest, interestFlowId: w.flow });
    expect(after.history[1].actorRegistrationId).toBeUndefined();
    for (const key of ["people", "withdrawals", "shares", "matches", "jobs"] as const) expect(after[key]).toEqual(before[key]);
    await w.close("Retry cannot rewrite original reason");
    expect(await w.snapshot()).toEqual(after);
  });
}

test("legacy missing flow gets neutral terminal flow and admin audit; notes remain when omitted", async () => {
  const w = await fixture();
  await w.t.run(ctx => ctx.db.delete(w.flow));
  await w.close();
  const s = await w.snapshot();
  expect(s.interests[0].notes).toBe("Existing note");
  expect(s.flows).toHaveLength(1);
  expect(s.flows[0]).toMatchObject({flowStatus: "closed", recipientDecision: "pending", requesterFinalApproval: "pending", recipientFinalApproval: "pending", photoDecision: "pending", closedReason: "Administrative closure (not a participant decision)."});
  expect(s.history.at(-1)).toMatchObject({actor:"admin", eventType:"admin_closed", interestFlowId:s.flows[0]._id});
});

for (const mode of ["declined", "withdrawn", "flow-declined", "flow-closed", "female-declined", "female-revoked", "missing", "reset", "linked", "dangling-match", "converted"] as const) {
  test("rejects " + mode + " atomically", async () => {
    const w = await fixture(true);
    await w.t.run(async ctx => {
      if (mode === "declined" || mode === "withdrawn") await ctx.db.patch(w.interest, {status:mode});
      if (mode === "flow-declined" || mode === "flow-closed") await ctx.db.patch(w.flow, {flowStatus:mode === "flow-declined" ? "declined" : "closed"});
      if (mode === "female-declined" || mode === "female-revoked") await ctx.db.patch(w.interest, {femaleWorkflow:{state:mode === "female-declined" ? "declined" : "revoked"}});
      if (mode === "missing") await ctx.db.delete(w.interest);
      if (mode === "reset") await ctx.db.patch(w.interest, {testReset:{at:4,actor:"admin",reason:"synthetic"}});
      if (mode === "converted") await ctx.db.patch(w.interest, {status:"converted_to_match"});
      if (mode === "linked" || mode === "dangling-match") {
        const match = await ctx.db.insert("matches", { maleRegistrationId:w.male, femaleRegistrationId:w.sister, interestId:w.interest, interestType:"mutual_interest", status:"reviewing", createdAt:1,updatedAt:1 });
        await ctx.db.patch(w.interest, {matchId:match});
        if (mode === "dangling-match") await ctx.db.delete(match);
      }
    });
    const before = await w.snapshot();
    await expect(w.close()).rejects.toThrow();
    expect(await w.snapshot()).toEqual(before);
  });
}

for (const adminSecret of [undefined, "wrong"]) test("requires admin credential " + adminSecret, async () => {
  const w = await fixture(), before = await w.snapshot();
  await expect(w.t.mutation(api.interests.updateStatus, {id:w.interest,status:"closed", ...(adminSecret ? {adminSecret} : {})})).rejects.toThrow("Unauthorized");
  expect(await w.snapshot()).toEqual(before);
});

test("already closed legacy row is a strict no-op", async () => {
  const w = await fixture();
  await w.t.run(ctx => ctx.db.patch(w.interest, {status:"closed"}));
  const before = await w.snapshot();
  await w.close("Do not rewrite history");
  expect(await w.snapshot()).toEqual(before);
});
