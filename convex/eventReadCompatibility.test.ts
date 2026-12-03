import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

afterEach(() => vi.restoreAllMocks());

async function fixture(gender: "male" | "female" = "male") {
  const t = convexTest(schema, modules);
  const now = Date.now();
  const data = await t.run(async ctx => {
    const profile = { name: "Viewer", email: "viewer@example.invalid", age: 30, gender, maritalStatus: "single", education: "College", job: "Engineer", phone: "555", status: "approved" as const, profileCompletionStatus: "completed" as const, createdAt: now };
    const viewer = await ctx.db.insert("registrations", profile);
    const other = await ctx.db.insert("registrations", { ...profile, email: "other@example.invalid" });
    for (const [registrationId, sessionHash] of [[viewer, "viewer"], [other, "other"]] as const) {
      await ctx.db.insert("applicantSessions", { registrationId, sessionHash, createdAt: now, expiresAt: now + 60000 });
    }
    const event = { title: "Public dinner", eventCode: "public", eventMonth: "2027-01", location: "Public venue", series: "1plus1_match", startsAt: now + 86400000, endsAt: now + 90000000, status: "scheduled" as const, maleCapacity: 10, femaleCapacity: 12, createdAt: now, updatedAt: now };
    const publicId = await ctx.db.insert("events", event);
    const selectedId = await ctx.db.insert("events", { ...event, title: "Private dinner", location: "Secret venue", eventCode: "secret-code", description: "Private instructions", adminNotes: "Private admin notes", publicEventNumber: 37, visibility: "selected", selectedApplicantIds: [viewer] });
    const rows = [];
    for (const eventId of [publicId, selectedId]) rows.push(await ctx.db.insert("eventRegistrations", { eventId, registrationId: viewer, gender, registrationStatus: "approved", confirmationStatus: "confirmed", attendanceStatus: "not_checked_in", eligibilityStatus: "approved_member", createdAt: now, updatedAt: now }));
    return { viewer, other, publicId, selectedId, rows, event, expiresAt: now + 60000 };
  });
  return { t, ...data };
}

// Oracle: e048 public query argument/DTO contract and selected7733's number-only
// history decision. Rejects method-kind breaks and a selected identity leaking
// logistics into an indefinitely reusable query response.
for (const gender of ["male", "female"] as const) test(`e048 query callers retain public service and selected history is number-only: ${gender}`, async () => {
  const { t, publicId, selectedId, rows, event } = await fixture(gender);
  const publicResult = await t.query(api.events.getPublicByCode, { eventCode: " public " });
  expect(publicResult).toEqual({ _id: publicId, visibility: "default", title: event.title, eventCode: "public", eventMonth: event.eventMonth, location: event.location, startsAt: event.startsAt, endsAt: event.endsAt, maleCapacity: 10, femaleCapacity: 12, maleAvailable: gender === "male" ? 9 : 10, femaleAvailable: gender === "female" ? 11 : 12, maleWaitlisted: false, femaleWaitlisted: false });
  expect(await t.query(api.events.getPublicByCode, { eventCode: "secret-code" })).toBeNull();
  expect(await t.query(api.events.getPublicByCode, { eventCode: "missing" })).toBeNull();
  const legacy = await t.query(api.events.getApplicantEvents, { sessionHash: "viewer" });
  expect(legacy.upcoming.map(e => e._id)).toEqual([publicId]);
  expect(legacy.history.find(r => r._id === rows[0])?.event?.title).toBe("Public dinner");
  expect(legacy.history.find(r => r._id === rows[1])).toEqual({ _id: rows[1], registrationStatus: "approved", confirmationStatus: "confirmed", attendanceStatus: "not_checked_in", eventReference: "Event #37", event: null, canWithdraw: true });
  for (const secret of ["Private dinner", "Secret venue", "secret-code", "Private instructions", "selectedApplicantIds", "Private admin notes", selectedId]) expect(JSON.stringify(legacy)).not.toContain(secret);
  const other = await t.query(api.events.getApplicantEvents, { sessionHash: "other" });
  expect(other.history).toEqual([]);
  expect(other.upcoming.map(e => e._id)).toEqual([publicId]);
  await expect(t.query(api.events.getApplicantEvents, { sessionHash: "missing" })).rejects.toThrow("Unauthorized");
  const fresh = await t.mutation(api.events.getApplicantEventsFresh, { sessionHash: "viewer" });
  expect(fresh.upcoming.map(e => e._id)).toContain(selectedId);
  expect(fresh.history.find(r => r._id === rows[1])?.event?.title).toBe("Private dinner");
  expect(await t.mutation(api.events.getPublicByCodeFresh, { eventCode: "public" })).toEqual(publicResult);
  // Withdrawal ownership remains enforced even though legacy history has no event ID.
  await expect(t.mutation(api.events.withdrawParticipation, { sessionHash: "other", eventRegistrationId: rows[1] })).rejects.toThrow();
  await t.mutation(api.events.withdrawParticipation, { sessionHash: "viewer", eventRegistrationId: rows[1] });
  expect((await t.query(api.events.getApplicantEvents, { sessionHash: "viewer" })).history.find(r => r._id === rows[1])).toMatchObject({ registrationStatus: "withdrawn", canWithdraw: false, event: null });
});

test("Fresh expiry has no intervening database writes; legacy never reveals selected details", async () => {
  const { t, expiresAt } = await fixture();
  const clock = vi.spyOn(Date, "now").mockReturnValue(expiresAt - 1);
  const args = { eventCode: "secret-code", sessionHash: "viewer" };
  expect(await t.mutation(api.events.getPublicByCodeFresh, args)).toMatchObject({ title: "Private dinner" });
  expect((await t.mutation(api.events.getApplicantEventsFresh, { sessionHash: "viewer" })).upcoming).toHaveLength(2);
  expect(await t.query(api.events.getPublicByCode, { eventCode: "secret-code" })).toBeNull();
  clock.mockReturnValue(expiresAt);
  expect(await t.mutation(api.events.getPublicByCodeFresh, args)).toBeNull();
  await expect(t.mutation(api.events.getApplicantEventsFresh, { sessionHash: "viewer" })).rejects.toThrow("Unauthorized");
  expect(await t.query(api.events.getPublicByCode, { eventCode: "secret-code" })).toBeNull();
});

for (const visibility of [undefined, "default"] as const) test(`legacy publication gates preserved for ${visibility ?? "unset"} audience`, async () => {
  const { t, publicId } = await fixture();
  await t.run(ctx => ctx.db.patch(publicId, { visibility, registrationOpensAt: Date.now() + 10000 }));
  expect(await t.query(api.events.getPublicByCode, { eventCode: "public" })).toBeNull();
  await t.run(ctx => ctx.db.patch(publicId, { registrationOpensAt: undefined, registrationClosesAt: Date.now() - 1 }));
  expect(await t.query(api.events.getPublicByCode, { eventCode: "public" })).toBeNull();
  await t.run(ctx => ctx.db.patch(publicId, { registrationClosesAt: undefined, status: "cancelled" }));
  expect(await t.query(api.events.getPublicByCode, { eventCode: "public" })).toBeNull();
});
