import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
const adminSecret = "mixed-version-synthetic";
beforeEach(() => vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret));
afterEach(() => vi.unstubAllEnvs());
const kinds = ["approved", "waitlisted", "confirmation_request", "cancelled", "reminder"] as const;
async function fixture(gender: "male" | "female" = "male", selected = false) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const now = Date.now();
    const registrationId = await ctx.db.insert("registrations", { name: "Synthetic Viewer", email: "viewer@example.invalid", age: 30, gender, maritalStatus: "single", education: "College", job: "Engineer", phone: "555", status: "approved", profileCompletionStatus: "completed", paymentStatus: "paid", createdAt: now });
    const eventId = await ctx.db.insert("events", { title: "Canary private title", location: "Canary venue", eventCode: "canary-code", eventMonth: "2027-01", series: "test", status: "scheduled", startsAt: now + 86400000, endsAt: now + 90000000, maleCapacity: 10, femaleCapacity: 10, createdAt: now, updatedAt: now, ...(selected ? { visibility: "selected" as const, selectedApplicantIds: [registrationId] } : {}) });
    const eventRegistrationId = await ctx.db.insert("eventRegistrations", { registrationId, eventId, gender, registrationStatus: "pending", confirmationStatus: "confirmed", attendanceStatus: "not_checked_in", eligibilityStatus: "approved_member", createdAt: now, updatedAt: now });
    return { registrationId, eventId, eventRegistrationId };
  });
  return { t, ...ids };
}
// Oracle: approved compatibility design. Legacy sends permanently fence public events;
// private sends require explicit V2 ownership. A late tokenless callback must change nothing.
for (const gender of ["male", "female"] as const) {
  for (const kind of kinds) test(`legacy default notification ${gender}/${kind} fences conversion and preserves force`, async () => {
    const { t, eventId, eventRegistrationId } = await fixture(gender);
    const claim = await t.mutation(api.events.claimEventRegistrationEmail, { adminSecret, eventRegistrationId, kind });
    expect(claim).toMatchObject({ claimed: true, eventTitle: "Canary private title" });
    await t.mutation(api.events.validateEventRegistrationEmail, { adminSecret, emailId: claim.emailId! });
    await t.mutation(api.events.recordEventRegistrationEmailSuccess, { adminSecret, emailId: claim.emailId! });
    expect((await t.mutation(api.events.claimEventRegistrationEmail, { adminSecret, eventRegistrationId, kind })).alreadySent).toBe(true);
    expect((await t.mutation(api.events.claimEventRegistrationEmail, { adminSecret, eventRegistrationId, kind, force: true })).claimed).toBe(true);
    await t.mutation(api.events.recordEventRegistrationEmailFailure, { adminSecret, emailId: claim.emailId!, error: "legacy failure" });
    await expect(t.mutation(api.events.update, { adminSecret, eventId, visibility: "selected" })).rejects.toThrow("must remain public");
    await expect(t.mutation(api.events.claimEventRegistrationEmailV2, { adminSecret, eventRegistrationId, kind, force: true, token: "new" })).rejects.toThrow("cannot be adopted");
  });
  test(`legacy receipt ${gender} fences after completion and never adopts V2`, async () => {
    const { t, eventId, eventRegistrationId } = await fixture(gender);
    const args = { adminSecret, eventRegistrationId, token: "old" };
    const claim = await t.mutation(api.events.claimRegistrationReceivedEmail, args);
    expect(claim).toMatchObject({ claimed: true, eventTitle: "Canary private title" });
    await t.mutation(api.events.validateRegistrationReceivedEmail, { ...args, key: claim.key! });
    await t.mutation(api.events.recordRegistrationReceivedEmailFailure, { ...args, key: claim.key! });
    await expect(t.mutation(api.events.update, { adminSecret, eventId, visibility: "selected" })).rejects.toThrow("must remain public");
    expect((await t.run(ctx => ctx.db.get(eventId)))?.legacyNamedSendExposed).toBe(true);
  });
  test(`selected ${gender} rejects both old claims before any ledger/fence write`, async () => {
    const { t, eventId, eventRegistrationId } = await fixture(gender, true);
    await expect(t.mutation(api.events.claimRegistrationReceivedEmail, { adminSecret, eventRegistrationId, token: "old" })).rejects.toThrow("public events only");
    for (const kind of kinds) await expect(t.mutation(api.events.claimEventRegistrationEmail, { adminSecret, eventRegistrationId, kind })).rejects.toThrow("public events only");
    expect(await t.run(ctx => ctx.db.query("receiptDeliveries").collect())).toEqual([]);
    expect(await t.run(ctx => ctx.db.query("eventRegistrationEmails").collect())).toEqual([]);
    expect((await t.run(ctx => ctx.db.get(eventId)))?.legacyNamedSendExposed).toBeUndefined();
  });
  for (const kind of kinds) test(`V2 ${gender}/${kind} survives tokenless legacy callbacks without releasing its guard`, async () => {
    const { t, eventId, eventRegistrationId } = await fixture(gender, true);
    const claim = await t.mutation(api.events.claimEventRegistrationEmailV2, { adminSecret, eventRegistrationId, kind, token: "v2" });
    const args = { adminSecret, emailId: claim.emailId!, token: "v2" };
    expect(await t.mutation(api.events.validateEventRegistrationEmailV2, args)).toMatchObject({ eventTitle: "Canary private title" });
    const before = await t.run(async ctx => ({ email: await ctx.db.get(claim.emailId!), guards: await ctx.db.query("eventSensitiveSends").collect() }));
    await expect(t.mutation(api.events.validateEventRegistrationEmail, { adminSecret, emailId: claim.emailId! })).rejects.toThrow("Legacy email claim");
    await t.mutation(api.events.recordEventRegistrationEmailSuccess, { adminSecret, emailId: claim.emailId! });
    await t.mutation(api.events.recordEventRegistrationEmailFailure, { adminSecret, emailId: claim.emailId!, error: "late" });
    expect(await t.run(async ctx => ({ email: await ctx.db.get(claim.emailId!), guards: await ctx.db.query("eventSensitiveSends").collect() }))).toEqual(before);
    await expect(t.mutation(api.events.update, { adminSecret, eventId, selectedApplicantIds: [] })).rejects.toThrow("unresolved sensitive email");
    await t.mutation(api.events.recordEventRegistrationEmailSuccessV2, args);
    await t.mutation(api.events.update, { adminSecret, eventId, selectedApplicantIds: [] });
  });
}
for (const family of ["receipt", "notification"] as const) for (const sent of [false, true]) test(`pre-expansion ${family} ${sent ? "sent" : "validated/inflight"} row fences conversion without marker`, async () => {
  const { t, eventId, eventRegistrationId, registrationId } = await fixture();
  await t.run(async ctx => {
    if (family === "receipt") {
      // Current attempt is irrelevant: old validated requests may still resume.
      await ctx.db.patch(eventRegistrationId, { receiptAttempt: 5000 });
      for (let i = 0; i < 1101; i++) await ctx.db.insert("receiptDeliveries", { protocol: "v2", key: `event-registration-received/${eventRegistrationId}/${String(i).padStart(6, "0")}`, token: "v2", leaseUntil: 0, firstAttemptAt: 1, name: "Synthetic", email: "viewer@example.invalid" });
      await ctx.db.insert("receiptDeliveries", { key: `event-registration-received/${eventRegistrationId}/999999`, token: "pre-expansion", leaseUntil: 0, firstAttemptAt: 1, name: "Synthetic", email: "viewer@example.invalid", ...(sent ? { sentAt: 2 } : {}) });
    } else {
      for (let i = 0; i < 101; i++) await ctx.db.insert("eventRegistrationEmails", { protocol: "v2", eventRegistrationId, registrationId, eventId, kind: "reminder", createdAt: 1, updatedAt: 1 });
      await ctx.db.insert("eventRegistrationEmails", { eventRegistrationId, registrationId, eventId, kind: "reminder", createdAt: 1, updatedAt: 1, ...(sent ? { sentAt: 2 } : {}) });
    }
  });
  await expect(t.mutation(api.events.update, { adminSecret, eventId, visibility: "selected" })).rejects.toThrow("must remain public");
});
test("unmailed and V2-only events can convert; rejected old claim cannot poison V2-only history", async () => {
  const { t, eventId, eventRegistrationId, registrationId } = await fixture();
  const args = { adminSecret, eventRegistrationId, token: "v2" };
  const receipt = await t.mutation(api.events.claimRegistrationReceivedEmailV2, args);
  expect((await t.mutation(api.events.claimRegistrationReceivedEmail, { ...args, token: "old" })).claimed).toBe(false);
  const validated = await t.mutation(api.events.validateRegistrationReceivedEmailV2, { ...args, key: receipt.key! });
  expect(validated.referenceOnly).toBe(false);
  const before = await t.run(ctx => ctx.db.query("eventSensitiveSends").collect());
  await t.mutation(api.events.recordRegistrationReceivedEmailFailure, { ...args, key: receipt.key!, error: "late" });
  expect(await t.run(ctx => ctx.db.query("eventSensitiveSends").collect())).toEqual(before);
  await t.mutation(api.events.recordRegistrationReceivedEmailFailureV2, { ...args, key: receipt.key! });
  await t.mutation(api.events.update, { adminSecret, eventId, visibility: "selected", selectedApplicantIds: [registrationId] });
  expect((await t.run(ctx => ctx.db.get(eventId)))?.visibility).toBe("selected");
});
test("failed legacy validation rolls back exposure; exhausted old receipt cannot be relabeled V2", async () => {
  const { t, eventId, eventRegistrationId } = await fixture();
  await t.run(ctx => ctx.db.insert("receiptDeliveries", { key: `event-registration-received/${eventRegistrationId}/0`, token: "old", leaseUntil: 0, firstAttemptAt: 1, name: "Synthetic", email: "viewer@example.invalid" }));
  const args = { adminSecret, eventRegistrationId, token: "old", key: `event-registration-received/${eventRegistrationId}/0` };
  await expect(t.mutation(api.events.validateRegistrationReceivedEmail, args)).rejects.toThrow("no longer current");
  expect((await t.run(ctx => ctx.db.get(eventId)))?.legacyNamedSendExposed).toBeUndefined();
  expect((await t.mutation(api.events.claimRegistrationReceivedEmailV2, { adminSecret, eventRegistrationId, token: "v2" })).error).toContain("cannot be adopted");
});
for (const gender of ["male", "female"] as const) for (const state of ["pending", "approved", "waitlisted", "rejected", "withdrawn"] as const) for (const blocked of ["rejected", "failed-background"] as const) test(`legacy ${gender}/${state}/${blocked} retains profile eligibility and rolls back all writes`, async () => {
  const { t, eventRegistrationId, registrationId, eventId } = await fixture(gender);
  await t.run(async ctx => {
    await ctx.db.patch(eventRegistrationId, { registrationStatus: state });
    await ctx.db.patch(registrationId, blocked === "rejected" ? { status: "rejected" } : { backgroundCheck: "failed" });
  });
  for (const kind of kinds) for (const force of [false, true]) await expect(t.mutation(api.events.claimEventRegistrationEmail, { adminSecret, eventRegistrationId, kind, force })).rejects.toThrow("unavailable");
  await expect(t.mutation(api.events.claimRegistrationReceivedEmail, { adminSecret, eventRegistrationId, token: "legacy" })).rejects.toThrow("unavailable");
  expect(await t.run(ctx => ctx.db.query("eventRegistrationEmails").collect())).toEqual([]);
  expect(await t.run(ctx => ctx.db.query("receiptDeliveries").collect())).toEqual([]);
  expect((await t.run(ctx => ctx.db.get(eventId)))?.legacyNamedSendExposed).toBeUndefined();
});
