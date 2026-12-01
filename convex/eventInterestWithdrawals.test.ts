/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

afterEach(() => vi.unstubAllEnvs());
type Gender = "male" | "female";
async function fixture(gender: Gender = "male") {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "withdrawal-test-only");
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const now = Date.now();
    const eventFields = { title: "Synthetic withdrawal event", eventCode: "withdrawal-test", eventMonth: "2026-11", series: "1plus1_match", location: "Test", startsAt: now - 2000, endsAt: now - 1000, status: "completed" as const, maleCapacity: 60, femaleCapacity: 60, createdAt: now, updatedAt: now };
    const event = await ctx.db.insert("events", { ...eventFields, interestSubmissionsEnabled: true });
    const otherEvent = await ctx.db.insert("events", { ...eventFields, eventCode: "other" });
    const people: Id<"registrations">[] = [];
    for (let i = 0; i < 10; i++) {
      const personGender = i < 2 ? gender : gender === "male" ? "female" : "male";
      const id = await ctx.db.insert("registrations", { name: "Synthetic Person " + i, publicApplicantNumber: i + 1, gender: personGender, age: 30, maritalStatus: "single", education: "College", job: "Engineer", email: i + "@withdrawal.example.test", phone: "555", status: "approved", searchStatus: "active", paymentStatus: "paid", profileCompletionStatus: "completed", createdAt: now });
      people.push(id);
      await ctx.db.insert("applicantSessions", { registrationId: id, sessionHash: "session" + i, expiresAt: now + 86400000, createdAt: now });
      for (const eventId of [event, otherEvent]) await ctx.db.insert("eventRegistrations", { eventId, registrationId: id, gender: personGender, registrationStatus: "approved", confirmationStatus: "confirmed", attendanceStatus: "attended", eligibilityStatus: "approved_member", createdAt: now, updatedAt: now });
    }
    return { event, otherEvent, people };
  });
  const submit = (target = 2, owner = 0, event = ids.event) => t.mutation(api.applicantInterests.submitInterestNumber, { sessionHash: "session" + owner, expectedEventId: event, applicantNumber: target + 1, applicantName: "Synthetic", photoConsent: "no" });
  const withdraw = (interestId: Id<"interests">, owner = 0) => t.mutation(api.applicantInterests.withdrawOutbound, { sessionHash: "session" + owner, interestId });
  const dashboard = (owner = 0) => t.query(api.applicantInterests.getDashboard, { sessionHash: "session" + owner });
  const snapshot = () => t.run(async ctx => ({ interests: await ctx.db.query("interests").collect(), counters: await ctx.db.query("eventInterestWithdrawals").collect(), flows: await ctx.db.query("interestFlows").collect(), events: await ctx.db.query("interestFlowEvents").collect() }));
  const assertCount = async (count: number, owner = 0) => {
    // Independent behavioral oracle: literal product limit, never production helpers/constants.
    for (const result of [await dashboard(owner), await t.query(api.applicantInterests.getInterestEligibility, { sessionHash: "session" + owner })]) {
      expect(result).toMatchObject({ eventWithdrawalCount: count, eventWithdrawalsRemaining: 3 - count, eventWithdrawalLimit: 3 });
    }
    const rows = await t.run(ctx => ctx.db.query("eventInterestWithdrawals").collect());
    const own = rows.filter(row => row.registrationId === ids.people[owner] && row.eventId === ids.event);
    expect(own).toHaveLength(count === 0 ? 0 : 1);
    if (count) expect(own[0].count).toBe(count);
  };
  return { t, ...ids, submit, withdraw, dashboard, snapshot, assertCount };
}

describe.each(["male", "female"] as const)("%s event withdrawals", gender => {
  test("0..3 successes refund exactly once; fourth is atomic, and submission still works", async () => {
    const f = await fixture(gender);
    await f.assertCount(0);
    for (let count = 1; count <= 3; count++) {
      const { interestId } = await f.submit(count + 1);
      expect((await f.dashboard()).interestSubmissions).toHaveLength(1);
      await f.withdraw(interestId);
      const row = await f.t.run(ctx => ctx.db.get(interestId));
      expect(row).toMatchObject({ status: "withdrawn", applicantWithdrawnAt: expect.any(Number), slotReturnedAt: expect.any(Number) });
      await f.assertCount(count);
      expect((await f.dashboard()).interestSubmissions).toHaveLength(0);
      const before = await f.snapshot();
      await f.withdraw(interestId);
      expect(await f.snapshot()).toEqual(before);
    }
    const fourth = await f.submit(5);
    const dashboard = await f.dashboard();
    expect([...dashboard.outbound, ...dashboard.privateDocumented].find(row => row.interestId === fourth.interestId)).toMatchObject({ withdrawalCount: 3, withdrawalsRemaining: 0 });
    const before = await f.snapshot();
    await expect(f.withdraw(fourth.interestId)).rejects.toThrow(/3 withdrawals/);
    expect(await f.snapshot()).toEqual(before);
    await f.submit(6); await f.submit(7);
    expect((await f.dashboard()).interestSubmissions).toHaveLength(3);
    await expect(f.submit(8)).rejects.toThrow(/maximum of 3 interests/);
  });

  test("concurrent duplicate retries consume/refund once and distinct attempts near limit admit only one", async () => {
    const f = await fixture(gender);
    const first = await f.submit(2);
    const retries = await Promise.allSettled([f.withdraw(first.interestId), f.withdraw(first.interestId), f.withdraw(first.interestId)]);
    expect(retries.every(result => result.status === "fulfilled")).toBe(true);
    await f.assertCount(1);
    const second = await f.submit(3); await f.withdraw(second.interestId);
    const a = await f.submit(4), b = await f.submit(5);
    const race = await Promise.allSettled([f.withdraw(a.interestId), f.withdraw(b.interestId)]);
    expect(race.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(race.filter(result => result.status === "rejected")).toHaveLength(1);
    await f.assertCount(3);
    const rows = await f.t.run(async ctx => [await ctx.db.get(a.interestId), await ctx.db.get(b.interestId)]);
    expect(rows.filter(row => row?.status === "withdrawn")).toHaveLength(1);
    expect(rows.filter(row => row?.slotReturnedAt !== undefined)).toHaveLength(1);
    expect((await f.dashboard()).interestSubmissions).toHaveLength(1);
    expect((await f.snapshot()).events.filter(row => row.eventType === "outbound_withdrawn")).toHaveLength(3);
  });

  test("durable counter survives interest deletion/recreation and isolates applicants and events", async () => {
    const f = await fixture(gender);
    for (let i = 0; i < 3; i++) {
      const row = await f.submit(2); await f.withdraw(row.interestId);
      await f.t.run(ctx => ctx.db.delete(row.interestId));
    }
    await f.assertCount(3);
    const recreated = await f.submit(2);
    await expect(f.withdraw(recreated.interestId)).rejects.toThrow(/3 withdrawals/);
    await f.assertCount(0, 1);
    const otherOwner = await f.submit(3, 1); await f.withdraw(otherOwner.interestId, 1);
    await f.assertCount(1, 1); await f.assertCount(3);
    await f.t.run(async ctx => { await ctx.db.patch(f.event, { interestSubmissionsEnabled: false }); await ctx.db.patch(f.otherEvent, { interestSubmissionsEnabled: true }); });
    expect(await f.dashboard()).toMatchObject({ eventWithdrawalCount: 0, eventWithdrawalsRemaining: 3 });
    const other = await f.submit(4, 0, f.otherEvent); await f.withdraw(other.interestId);
    expect(await f.dashboard()).toMatchObject({ eventWithdrawalCount: 1, eventWithdrawalsRemaining: 2 });
    const counters = (await f.snapshot()).counters;
    expect(counters.map(row => row.count).sort()).toEqual([1, 1, 3]);
  });

  test("legacy withdrawn rows do not backfill on reads or retries", async () => {
    const f = await fixture(gender);
    const legacy = await f.submit(2);
    await f.t.run(ctx => ctx.db.patch(legacy.interestId, { status: "withdrawn", slotReturnedAt: 100 }));
    const before = await f.snapshot();
    await f.assertCount(0);
    await f.withdraw(legacy.interestId);
    expect(await f.snapshot()).toEqual(before);
    const unrefunded = await f.submit(3);
    await f.t.run(ctx => ctx.db.patch(unrefunded.interestId, { status: "withdrawn" }));
    await expect(f.withdraw(unrefunded.interestId)).rejects.toThrow(/no longer/);
    await f.assertCount(0);
    const fresh = await f.submit(4); await f.withdraw(fresh.interestId);
    await f.assertCount(1);
  });

  test.each(["admin_entered", "email", "whatsapp"] as const)("manual event origin %s consumes allowance but never creates a submission slot", async source => {
    const f = await fixture(gender);
    const charged = await f.submit(2);
    for (let count = 1; count <= 4; count++) {
      const interestId = await f.t.mutation(api.interests.create, { adminSecret: "withdrawal-test-only", fromRegistrationId: f.people[0], toRegistrationId: f.people[count + 2], eventId: f.event, source });
      if (count === 4) {
        const before = await f.snapshot();
        await expect(f.withdraw(interestId)).rejects.toThrow(/3 withdrawals/);
        expect(await f.snapshot()).toEqual(before);
      } else {
        await f.withdraw(interestId);
        expect(await f.t.run(ctx => ctx.db.get(interestId))).toMatchObject({ status: "withdrawn", applicantWithdrawnAt: expect.any(Number) });
        expect((await f.t.run(ctx => ctx.db.get(interestId)))?.slotReturnedAt).toBeUndefined();
        await f.assertCount(count);
        const before = await f.snapshot(); await f.withdraw(interestId); expect(await f.snapshot()).toEqual(before);
      }
      expect((await f.dashboard()).interestSubmissions.map(row => row.interestId)).toEqual([charged.interestId]);
    }
  });
});

test.each(["absent", "expired", "revoked", "wrong-owner", "archived-owner", "archived-recipient", "pending", "closed", "advanced-flow", "advanced-female"])("invalid withdrawal %s makes no ledger/refund/flow writes", async reason => {
  const f = await fixture(reason === "advanced-female" ? "female" : "male");
  const { interestId } = await f.submit();
  let sessionHash = "session0";
  await f.t.run(async ctx => {
    const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", "session0")).unique();
    if (reason === "absent") sessionHash = "missing";
    if (reason === "wrong-owner") sessionHash = "session1";
    if (reason === "expired") await ctx.db.patch(session!._id, { expiresAt: 0 });
    if (reason === "revoked") await ctx.db.patch(session!._id, { revokedAt: Date.now() });
    if (reason.startsWith("archived")) await ctx.db.patch(f.people[reason === "archived-owner" ? 0 : 2], { archivedAt: Date.now() });
    if (reason === "pending") await ctx.db.patch(f.people[0], { status: "pending" });
    if (reason === "closed") await ctx.db.patch(interestId, { status: "closed" });
    if (reason === "advanced-female") await ctx.db.patch(interestId, { femaleWorkflow: { state: "awaiting_brother_review" } });
    if (reason === "advanced-flow") {
      const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", interestId)).unique();
      await ctx.db.patch(flow!._id, { flowStatus: "bio_review" });
    }
  });
  const before = await f.snapshot();
  await expect(f.t.mutation(api.applicantInterests.withdrawOutbound, { sessionHash, interestId })).rejects.toThrow();
  expect(await f.snapshot()).toEqual(before);
});

test.each(["male", "female"] as const)("%s non-event manual matching remains unlimited and does not consume event allowance", async gender => {
  const f = await fixture(gender);
  // Non-event matching uses the schema-required manual-admin sentinel event.
  await f.t.run(ctx => ctx.db.patch(f.otherEvent, { eventCode: "manual-admin", series: "manual" }));
  for (let i = 2; i < 6; i++) {
    const interestId = await f.t.mutation(api.interests.create, { adminSecret: "withdrawal-test-only", fromRegistrationId: f.people[0], toRegistrationId: f.people[i], eventId: f.otherEvent, source: "admin_entered" });
    await f.withdraw(interestId);
    expect((await f.t.run(ctx => ctx.db.get(interestId)))?.slotReturnedAt).toBeUndefined();
  }
  await f.assertCount(0);
  expect((await f.snapshot()).counters).toEqual([]);
});

test("Keep Open remains allowed at exhausted allowance; no refund or ledger mutation", async () => {
  const f = await fixture("female");
  for (let i = 2; i < 5; i++) { const row = await f.submit(i); await f.withdraw(row.interestId); }
  const incoming = await f.submit(0, 5);
  const before = (await f.snapshot()).counters;
  await f.t.mutation(api.applicantInterests.respondToInbound, { sessionHash: "session0", interestId: incoming.interestId, decision: "keep_open" });
  expect((await f.snapshot()).counters).toEqual(before);
  expect(await f.t.run(ctx => ctx.db.get(incoming.interestId))).toMatchObject({ status: "deferred" });
  expect((await f.t.run(ctx => ctx.db.get(incoming.interestId)))?.slotReturnedAt).toBeUndefined();
  await f.assertCount(3);
});

test("sender can withdraw after Keep Open even when event submissions close", async () => {
  const f = await fixture("male");
  const { interestId } = await f.submit(2);
  await f.t.mutation(api.applicantInterests.respondToInbound, { sessionHash: "session2", interestId, decision: "keep_open" });
  await f.t.run(ctx => ctx.db.patch(f.event, { interestSubmissionsEnabled: false, status: "cancelled" }));
  expect((await f.dashboard()).outbound.find(row => row.interestId === interestId)?.canWithdraw).toBe(true);
  await f.withdraw(interestId);
  const after = await f.snapshot();
  expect(after.counters).toHaveLength(1);
  expect(after.counters[0].count).toBe(1);
  expect(after.interests[0]).toMatchObject({ status: "withdrawn", slotReturnedAt: expect.any(Number) });
});
