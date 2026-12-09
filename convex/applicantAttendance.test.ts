process.env.ATTENDANCE_ADMIN_SECRET ??= "synthetic-admin-test";
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
const list = makeFunctionReference<"query">("eventAttendees:list");
const setAttendance = makeFunctionReference<"mutation">("eventAttendees:setAttendance");
async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const now = Date.now();
    const event = await ctx.db.insert("events", { title: "Match", eventCode: "test", eventMonth: "2026-10", series: "1plus1_match", location: "Test", startsAt: now - 2000, endsAt: now - 1000, status: "completed", interestSubmissionsEnabled: true, maleCapacity: 60, femaleCapacity: 60, createdAt: now, updatedAt: now });
    const people = [];
    for (let index = 0; index < 5; index++) {
      const id = await ctx.db.insert("registrations", { publicApplicantNumber: index + 1, name: "Person " + (index + 1), age: 30, gender: index === 0 ? "male" : "female", maritalStatus: "single", education: "College", job: "Engineer", email: index + "@test.com", phone: "555", status: "approved", paymentStatus: "paid", profileCompletionStatus: "completed", photoSharingPermission: "ask_me_first", createdAt: now });
      people.push(id);
      await ctx.db.insert("applicantSessions", { registrationId: id, sessionHash: "session" + index, expiresAt: now + 100000, createdAt: now });
      await ctx.db.insert("eventAttendees", { eventId: event, registrationId: id, addedAt: now });
      await ctx.db.insert("eventRegistrations", { eventId: event, registrationId: id, gender: index === 0 ? "male" : "female", registrationStatus: "approved", attendanceStatus: "attended", confirmationStatus: "confirmed", eligibilityStatus: "approved_member", createdAt: now, updatedAt: now });
    }
    return { event, people };
  });
  const submit = (number = 2, name = "Person") => ({ photoConsent: "no" as const, expectedEventId: ids.event, sessionHash: "session0", applicantNumber: number, applicantName: name });
  return { t, ...ids, submit };
}
test("requires session and exact number; no applicant directory in either portal response", async () => {
  const { t, submit } = await fixture();
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, { ...submit(), sessionHash: "forged" })).rejects.toThrow("Unauthorized");
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(2, "Wrong"))).resolves.toHaveProperty("interestId");
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(999))).rejects.toThrow("could not be verified");
  const dashboard = await t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" });
  expect(dashboard).not.toHaveProperty("eligibleInterestTargets");
  expect(dashboard.canSubmitInterest).toBe(true);
  const events = await t.mutation(api.events.getApplicantEventsFresh, { sessionHash: "session0" });
  expect(events).not.toHaveProperty("eligibleInterestTargetIds");
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(2, "  PERSON  "))).resolves.toHaveProperty("interestId");
});
test("only sender needs selected matching event approval and attendance; Real Talk is attendance-only", async () => {
  const { t, event, people, submit } = await fixture();
  await t.run(async ctx => {
    const row = await ctx.db.query("eventRegistrations").withIndex("by_eventId_and_registrationId", q => q.eq("eventId", event).eq("registrationId", people[1])).unique();
    await ctx.db.delete(row!._id);
  });
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit())).resolves.toHaveProperty("interestId");
  await t.run(async ctx => {
    const old = await ctx.db.get(event);
    const { _id, _creationTime, ...data } = old!;
    void _id; void _creationTime;
    await ctx.db.insert("events", { ...data, interestSubmissionsEnabled: false, eventCode: "talk", series: "real_talk", endsAt: Date.now() - 100 });
  });
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(3))).resolves.toHaveProperty("interestId");
  await t.run(async ctx => {
    const old = await ctx.db.get(event);
    const { _id, _creationTime, ...data } = old!;
    void _id; void _creationTime;
    await ctx.db.insert("events", { ...data, interestSubmissionsEnabled: false, eventCode: "new-match", endsAt: Date.now() - 50 });
  });
  expect((await t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" })).canSubmitInterest).toBe(true);
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(3))).resolves.toHaveProperty("interestId");
  expect((await t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" })).outbound).toHaveLength(2);
});
test("photo URLs require owner consent, even after contact sharing", async () => {
  const { t, people, submit } = await fixture();
  await t.run(async ctx => {
    const image = await ctx.storage.store(new Blob(["photo"], { type: "image/png" }));
    await ctx.db.patch(people[0], { imageStorageIds: [image] });
  });
  const result = await t.mutation(api.applicantInterests.submitInterestNumber, submit());
  const dashboard = () => t.query(api.applicantInterests.getDashboard, { sessionHash: "session1" });
  expect((await dashboard()).inbound[0].counterparty?.imageUrls).toEqual([]);
  await t.run(async ctx => {
    const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", result.interestId)).unique();
    await ctx.db.patch(flow!._id, { contactSharedAt: Date.now() });
  });
  expect((await dashboard()).inbound[0].counterparty?.imageUrls).toEqual([]);
  await t.run(async ctx => { await ctx.db.patch(people[0], { photoSharingPermission: "yes" }); });
  expect((await dashboard()).inbound[0].counterparty?.imageUrls).toEqual([]);
});
test("withdrawal returns exactly one of three event slots", async () => {
  const { t, submit } = await fixture();
  const first = await t.mutation(api.applicantInterests.submitInterestNumber, submit());
  await t.mutation(api.applicantInterests.withdrawOutbound, { sessionHash: "session0", interestId: first.interestId });
  await t.mutation(api.applicantInterests.submitInterestNumber, submit(3));
  await t.mutation(api.applicantInterests.submitInterestNumber, submit(4));
  await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(5))).resolves.toHaveProperty("interestId");
});
test("retired attendance writer fails closed and preserves historical data", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "test-secret");
  try {
    const { t, event, people } = await fixture();
    await expect(t.query(list, { adminSecret: "wrong" })).rejects.toThrow("Unauthorized");
    const args = { adminSecret: "test-secret", eventId: event, registrationId: people[0], attending: false };
    await expect(t.mutation(setAttendance, args)).rejects.toThrow("retired");
    expect((await t.query(list, { adminSecret: "test-secret", eventId: event })).total).toBe(5);
    await t.run(ctx => ctx.db.patch(event, { interestSubmissionsEnabled: false }));
    await expect(t.mutation(api.events.deleteEvent, { adminSecret: "test-secret", eventId: event })).rejects.toThrow("attendance history");
  } finally { vi.unstubAllEnvs(); }
});

test("profile share links cannot bypass photo consent, including legacy links", async () => {
  const { t, people } = await fixture();
  await expect(t.mutation(api.profileShares.create, { adminSecret: process.env.ATTENDANCE_ADMIN_SECRET!,  ownerRegistrationId: people[0], recipientRegistrationId: people[1], includeImages: true, shareToken: "test-share" })).rejects.toThrow("consent");
  await t.run(async ctx => {
    const image = await ctx.storage.store(new Blob(["photo"], { type: "image/png" }));
    await ctx.db.patch(people[0], { imageStorageIds: [image] });
    await ctx.db.insert("profileShares", { ownerRegistrationId: people[0], recipientRegistrationId: people[1], includeImages: true, shareToken: "legacy-share", status: "shared", createdAt: Date.now(), updatedAt: Date.now() });
  });
  const share = await t.query(api.profileShares.getByShareToken, { shareToken: "legacy-share" });
  expect(share?.includeImages).toBe(false);
  expect(share?.owner).not.toHaveProperty("imageStorageIds");
  expect(share?.images).toEqual([]);
});

for (const gender of ["male", "female"] as const) {
  test(`event cap race, duplicate race and rollover for ${gender}`, async () => {
    const { t, people, event, submit } = await fixture();
    await t.run(async ctx => {
      for (let i = 0; i < people.length; i++) await ctx.db.patch(people[i], { gender: i === 0 ? gender : gender === "male" ? "female" : "male" });
    });
    const duplicates = await Promise.allSettled([t.mutation(api.applicantInterests.submitInterestNumber, submit()), t.mutation(api.applicantInterests.submitInterestNumber, submit())]);
    expect(duplicates.filter(r => r.status === "fulfilled")).toHaveLength(2);
    const race = await Promise.allSettled([3, 4, 5].map(n => t.mutation(api.applicantInterests.submitInterestNumber, submit(n))));
    expect(race.filter(r => r.status === "fulfilled")).toHaveLength(2);
    const dashboard = () => t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" });
    expect((await dashboard()).interestSubmissions).toHaveLength(3);
    const first = (await dashboard()).interestSubmissions[0];
    await t.run(async ctx => { await ctx.db.patch(first.interestId, { status: "declined" }); });
    await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit())).rejects.toThrow("already submitted");
    await expect(t.mutation(api.interests.remove, { adminSecret: process.env.ATTENDANCE_ADMIN_SECRET!,  id: first.interestId })).rejects.toThrow("retained");
    const next = await t.run(async ctx => {
      await ctx.db.patch(event, { interestSubmissionsEnabled: false });
      const old = (await ctx.db.get(event))!;
      const { _id, _creationTime, ...fields } = old; void _id; void _creationTime;
      const next = await ctx.db.insert("events", { ...fields, interestSubmissionsEnabled: true, eventCode: "rollover", startsAt: Date.now() - 100, endsAt: Date.now() + 10000, status: "scheduled" });
      for (const id of people) await ctx.db.insert("eventRegistrations", { eventId: next, registrationId: id, gender, registrationStatus: "approved", attendanceStatus: "attended", confirmationStatus: "confirmed", eligibilityStatus: "approved_member", createdAt: Date.now(), updatedAt: Date.now() });
      return next;
    });
    expect((await dashboard()).interestSubmissions).toHaveLength(0);
    await expect(t.mutation(api.applicantInterests.submitInterestNumber, { ...submit(), expectedEventId: next })).resolves.toHaveProperty("interestId");
  });
}

test("alternate public create cannot forge submissions or bypass session verification", async () => {
  const { t, event, people } = await fixture();
  for (const source of ["platform_submission", "admin_entered"] as const) {
    await expect(t.mutation(api.interests.create, { fromRegistrationId: people[0], toRegistrationId: people[1], eventId: event, source })).rejects.toThrow("Unauthorized");
  }
});

for (const gender of ["male", "female"] as const) test("Events approved AND attended gate, revocation and legacy isolation: " + gender, async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "test-secret");
  try {
    const { t, event, people, submit } = await fixture();
    const id = await t.run(async ctx => {
      for (let i = 0; i < people.length; i++) await ctx.db.patch(people[i], { gender: i === 0 ? gender : gender === "male" ? "female" : "male" });
      const row = await ctx.db.query("eventRegistrations").withIndex("by_eventId_and_registrationId", q => q.eq("eventId", event).eq("registrationId", people[0])).unique();
      return row!._id;
    });
    const dashboard = () => t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" });
    // Historical separate-table attendance never overrides the current Events state.
    for (const registrationStatus of ["pending", "approved"] as const) {
      for (const attendanceStatus of ["not_checked_in", "attended", "no_show"] as const) {
        await t.run(ctx => ctx.db.patch(id, { registrationStatus, attendanceStatus }));
        const eligible = registrationStatus === "approved" && attendanceStatus === "attended";
        expect((await dashboard()).canSubmitInterest).toBe(eligible);
        if (!eligible) await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit())).rejects.toThrow("approved, confirmed, and checked in");
      }
    }
    await expect(t.mutation(api.events.updateAttendanceStatus, { adminSecret: "forged", eventRegistrationId: id, attendanceStatus: "attended" })).rejects.toThrow("Unauthorized");
    const args = { adminSecret: "test-secret", eventRegistrationId: id };
    await t.mutation(api.events.updateAttendanceStatus, { ...args, attendanceStatus: "attended" });
    expect((await dashboard()).canSubmitInterest).toBe(true);
    await t.mutation(api.events.updateAttendanceStatus, { ...args, attendanceStatus: "not_checked_in" });
    expect((await dashboard()).canSubmitInterest).toBe(false);
    await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit())).rejects.toThrow("approved, confirmed, and checked in");
    await t.run(ctx => ctx.db.delete(id));
    expect((await dashboard()).canSubmitInterest).toBe(false);
    expect((await t.query(list, { adminSecret: "test-secret", eventId: event })).total).toBe(5);
  } finally { vi.unstubAllEnvs(); }
});

for (const gender of ["male", "female"] as const) test("4257 atomic refund and replacement " + gender, async () => {
  const { t, people, submit } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < people.length; i++) await ctx.db.patch(people[i], { gender: i === 0 ? gender : gender === "male" ? "female" : "male" }); });
  const first = await t.mutation(api.applicantInterests.submitInterestNumber, submit());
  await t.mutation(api.applicantInterests.submitInterestNumber, submit(3));
  await t.mutation(api.applicantInterests.submitInterestNumber, submit(4));
  const args = { sessionHash: "session0", interestId: first.interestId };
  await Promise.all([t.mutation(api.applicantInterests.withdrawOutbound, args), t.mutation(api.applicantInterests.withdrawOutbound, args)]);
  expect((await t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" })).interestSubmissions).toHaveLength(2);
  const replacement = await t.mutation(api.applicantInterests.submitInterestNumber, submit(5));
  expect(replacement.interestId).toBeTruthy();
  expect((await t.query(api.applicantInterests.getDashboard, { sessionHash: "session0" })).interestSubmissions).toHaveLength(3);
  expect((await t.run(ctx => ctx.db.query("interestFlowEvents").collect())).filter(e => e.interestId === first.interestId && e.eventType === "outbound_withdrawn")).toHaveLength(1);
});
for (const gender of ["male", "female"] as const) test("4397 unlimited first-name checks preserve auth, eligibility and submission cap: " + gender, async () => {
 const { t, people, event, submit } = await fixture();
 await t.run(async ctx => { for (let i = 0; i < people.length; i++) await ctx.db.patch(people[i], { gender: i === 0 ? gender : gender === "male" ? "female" : "male" }); });
 const args = { sessionHash: "session0", applicantNumber: 2, expectedEventId: event };
 await expect(t.mutation(api.applicantInterests.lookupInterestName, { ...args, sessionHash: "forged" })).rejects.toThrow("Unauthorized");
 for (let i = 0; i < 30; i++) {
   expect(await t.mutation(api.applicantInterests.lookupInterestName, args)).toEqual({ firstName: "Person" });
   expect(await t.mutation(api.applicantInterests.lookupInterestName, { ...args, applicantNumber: 9999 })).toEqual({ firstName: null });
 }
 expect(await t.run(ctx => ctx.db.query("interestLookups").collect())).toEqual([]);
 const legacy = await t.run(async ctx => {
   await ctx.db.insert("applicantSessions", { registrationId: people[0], sessionHash: "rotated", createdAt: Date.now(), expiresAt: Date.now() + 99999 });
   return await ctx.db.insert("interestLookups", { registrationId: people[0], windowStart: Date.now(), count: 999 });
 });
 const before = await t.run(ctx => ctx.db.get(legacy));
 for (let i = 0; i < 20; i++) expect(await t.mutation(api.applicantInterests.lookupInterestName, { ...args, sessionHash: "rotated" })).toEqual({ firstName: "Person" });
 // ID-only submissions remain independent of lookup history, including legacy counters.
 for (const applicantNumber of [2, 3, 4]) await expect(t.mutation(api.applicantInterests.submitInterestNumber, { sessionHash: "session0", expectedEventId: event, applicantNumber })).resolves.toHaveProperty("interestId");
 await expect(t.mutation(api.applicantInterests.submitInterestNumber, submit(5))).rejects.toThrow("maximum of 3");
 expect(await t.run(ctx => ctx.db.get(legacy))).toEqual(before);
 expect(await t.mutation(api.applicantInterests.lookupInterestName, { ...args, applicantNumber: 1 })).toEqual({ firstName: null });
 await t.run(ctx => ctx.db.patch(people[1], { status: "rejected" }));
 expect(await t.mutation(api.applicantInterests.lookupInterestName, args)).toEqual({ firstName: null });
 await t.run(ctx => ctx.db.patch(people[1], { status: "approved", archivedAt: Date.now() }));
 expect(await t.mutation(api.applicantInterests.lookupInterestName, args)).toEqual({ firstName: null });
 await t.run(ctx => ctx.db.patch(people[1], { archivedAt: undefined }));
 await t.run(ctx => ctx.db.patch(people[0], { status: "pending" }));
 expect(await t.mutation(api.applicantInterests.lookupInterestName, args)).toEqual({ firstName: null });
 await t.run(ctx => ctx.db.patch(people[0], { status: "approved" }));
 const attendance = await t.run(ctx => ctx.db.query("eventRegistrations").withIndex("by_eventId_and_registrationId", q => q.eq("eventId", event).eq("registrationId", people[0])).unique());
 for (const patch of [{ attendanceStatus: "not_checked_in" as const }, { attendanceStatus: "attended" as const, confirmationStatus: "not_confirmed" as const }]) {
   await t.run(ctx => ctx.db.patch(attendance!._id, patch));
   expect(await t.mutation(api.applicantInterests.lookupInterestName, args)).toEqual({ firstName: null });
 }
 await t.run(ctx => ctx.db.patch(attendance!._id, { confirmationStatus: "confirmed" }));
 await t.run(ctx => ctx.db.patch(event, { interestSubmissionsEnabled: false }));
 expect(await t.mutation(api.applicantInterests.lookupInterestName, args)).toEqual({ firstName: null });
 await t.run(ctx => ctx.db.patch(people[0], { archivedAt: Date.now() }));
 await expect(t.mutation(api.applicantInterests.lookupInterestName, args)).rejects.toThrow();
});
