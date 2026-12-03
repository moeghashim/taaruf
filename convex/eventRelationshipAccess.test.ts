import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { relationshipEventAccess } from "./eventRelationshipAccess";
import { finalParticipants } from "./finalRequest";
import { contactsVisible, deliveryParticipants } from "./contactGate";
const adminSecret = "synthetic-event-relationship";
afterEach(() => vi.unstubAllEnvs());
async function fixture(female = false) {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret);
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const now = Date.now();
    const base = { age: 30, maritalStatus: "single", education: "College", job: "Engineer", phone: "5550100", status: "approved" as const, profileCompletionStatus: "completed" as const, createdAt: now };
    const male = await ctx.db.insert("registrations", { ...base, gender: "male", name: "Brother", email: "brother@example.com" });
    const sister = await ctx.db.insert("registrations", { ...base, gender: "female", name: "Sister", email: "sister@example.com" });
    const event = await ctx.db.insert("events", { title: "SECRET_EVENT", eventCode: "SECRET_CODE", eventMonth: "2026-11", series: "test", location: "SECRET_PLACE", startsAt: now, endsAt: now, status: "completed", maleCapacity: 2, femaleCapacity: 2, createdAt: now, updatedAt: now });
    const fromRegistrationId = female ? sister : male, toRegistrationId = female ? male : sister;
    const interest = await ctx.db.insert("interests", { fromRegistrationId, toRegistrationId, eventId: event, source: "platform_submission", status: "active", visibility: female ? "internal_only" : "admin_actionable", ...(female ? { femaleWorkflow: { state: "awaiting_sister_confirmation" as const, brotherAcceptedAt: now, reviewTokenHash: "a".repeat(64), reviewExpiresAt: now + 86400000 } } : {}), createdAt: now, updatedAt: now });
    const flow = await ctx.db.insert("interestFlows", { interestId: interest, fromRegistrationId, toRegistrationId, flowStatus: "bio_review", recipientDecision: "accepted", requesterFinalApproval: "pending", recipientFinalApproval: "pending", photoDecision: "pending", bioVisibleAt: now, createdAt: now, updatedAt: now });
    for (const [registrationId, sessionHash] of [[male, "male"], [sister, "female"]] as const) await ctx.db.insert("applicantSessions", { registrationId, sessionHash, expiresAt: now + 86400000, createdAt: now });
    return { male, sister, event, interest, flow };
  });
  return { t, ...ids };
}
for (const female of [false, true]) for (const removed of ["male", "female"] as const) {
  test(`direction ${female} removal ${removed} denies review/final/direct reads without rewriting history`, async () => {
    const f = await fixture(female), {t, interest} = f;
    expect(await t.run(async ctx => relationshipEventAccess(ctx, (await ctx.db.get(interest))!))).toBe(true);
    await t.run(ctx => ctx.db.patch(f.event, { visibility: "selected", selectedApplicantIds: [f.male, f.sister] }));
    expect(await t.run(ctx => finalParticipants(ctx, interest, f.male))).toBeTruthy();
    const before = await t.run(ctx => ctx.db.get(interest));
    await t.run(ctx => ctx.db.patch(f.event, { selectedApplicantIds: [removed === "male" ? f.sister : f.male] }));
    for (const sessionHash of ["male", "female"]) {
      await expect(t.query(api.applicantInterests.getDashboard, { sessionHash, connectionId: interest })).rejects.toThrow("unavailable");
      const dashboard = await t.query(api.applicantInterests.getDashboard, { sessionHash });
      for (const row of [...dashboard.inbound, ...dashboard.outbound, ...dashboard.privateDocumented]) {
        expect(row.counterparty).toBeNull(); expect(row.canFinalApprove).toBe(false); expect(row.canRespond).toBe(false);
      }
      expect(JSON.stringify(dashboard)).not.toContain("SECRET");
      if (female) await expect(t.query(api.femaleInterestWorkflow.getReviewAccess, { sessionHash, interestId: interest })).rejects.toThrow("unavailable");
      else await expect(t.mutation(api.applicantInterests.giveFinalApproval, { sessionHash, interestId: interest, approved: true })).rejects.toThrow("unavailable");
    }
    if (female) {
      await expect(t.mutation(api.femaleInterestWorkflow.brotherFinal, { sessionHash: "male", interestId: interest, approved: true })).rejects.toThrow("unavailable");
      await expect(t.mutation(api.femaleInterestWorkflow.confirm, { sessionHash: "female", interestId: interest, confirmed: true })).rejects.toThrow("unavailable");
      await expect(t.mutation(api.femaleInterestWorkflow.respond, { sessionHash: "male", interestId: interest, decision: "accept" })).rejects.toThrow("unavailable");
    } else await expect(t.mutation(api.applicantInterests.respondToInbound, { sessionHash: "female", interestId: interest, decision: "accept" })).rejects.toThrow("unavailable");
    await expect(t.run(ctx => finalParticipants(ctx, interest, f.male))).rejects.toThrow("unavailable");
    expect(await t.run(ctx => ctx.db.get(interest))).toEqual(before);
    if (female) await t.mutation(api.femaleInterestWorkflow.revokeReview, { adminSecret, interestId: interest });
  });
}
test("interest and match bearer grants recheck both participants; admin and independent shares remain", async () => {
  const f = await fixture(), {t, interest} = f;
  const match = await t.run(async ctx => {
    const match = await ctx.db.insert("matches", { maleRegistrationId: f.male, femaleRegistrationId: f.sister, interestId: interest, interestType: "mutual_interest", status: "contact_shared", contactGate: "contacts_released", createdAt: Date.now(), updatedAt: Date.now() });
    await ctx.db.patch(interest, { matchId: match });
    await ctx.db.patch(f.flow, { contactSharedAt: Date.now(), flowStatus: "contact_shared" });
    return match;
  });
  for (const [shareToken, context] of [["interest", {interestId: interest}], ["match", {matchId: match}], ["independent", {}]] as const) {
    await t.mutation(api.profileShares.create, {adminSecret, ownerRegistrationId: f.male, recipientRegistrationId: f.sister, includeImages: false, shareToken, ...context});
    expect(await t.query(api.profileShares.getByShareToken, {shareToken})).toBeTruthy();
  }
  await t.run(ctx => ctx.db.patch(f.event, { visibility: "selected", selectedApplicantIds: [] }));
  for (const shareToken of ["interest", "match"]) {
    expect(await t.query(api.profileShares.getByShareToken, {shareToken})).toBeNull();
    await expect(t.mutation(api.profileShares.markViewed, {shareToken})).rejects.toThrow();
  }
  expect(await t.query(api.profileShares.getByShareToken, {shareToken: "independent"})).toBeTruthy();
  expect(await t.query(api.profileShares.getAll, {adminSecret})).toHaveLength(3);
  await expect(t.query(api.profileShares.getAll, {})).rejects.toThrow();
  expect(await t.run(async ctx => contactsVisible(ctx, (await ctx.db.get(interest))!, await ctx.db.get(f.flow)))).toBe(false);
  await expect(t.run(ctx => deliveryParticipants(ctx, interest))).rejects.toThrow("unavailable");
});
test("queued final request final-send validation denies removal after claim and payload freeze", async () => {
  for (const female of [false, true]) {
    const f = await fixture(female), {t, interest} = f;
    vi.stubEnv("FEMALE_WORKFLOW_EMAIL_MODE", "brother-final-request-production");
    vi.stubEnv("FEMALE_WORKFLOW_PRODUCTION_APPROVED", "true");
    vi.stubEnv("FEMALE_WORKFLOW_PORTAL_URL", "https://www.1plus1match.com");
    vi.stubEnv("FEMALE_WORKFLOW_EMAIL_FROM", "test@example.com");
    vi.stubEnv("FEMALE_WORKFLOW_RESEND_API_KEY", "synthetic-only");
    const id = await t.run(async ctx => {
      const now = Date.now(), at = now - 1000;
      await ctx.db.insert("settings", {key: "finalRequestEmailActivatedAt", value: String(at)});
      return await ctx.db.insert("femaleWorkflowDeliveries", {interestId: interest, recipientId: f.male, kind: "final_request", key: interest + ":final_request:" + f.male, status: "pending", attempts: 0, createdAt: now - 100, nextAttemptAt: now - 100, finalActivationAt: at, finalRecipientEmail: "brother@example.com"});
    });
    const claims = await t.mutation(internal.femaleWorkflowDelivery.claim, {});
    expect(claims).toHaveLength(1);
    const attempt = claims[0].attempts;
    expect(await t.mutation(internal.femaleWorkflowDelivery.markAttempt, {id, attempt})).toBeTruthy();
    await t.run(ctx => ctx.db.patch(f.event, {visibility: "selected", selectedApplicantIds: []}));
    expect(await t.mutation(internal.femaleWorkflowDelivery.authorizeSend, {id, attempt})).toBe(false);
  }
});

test("explicit reciprocal aliases cannot bypass selected scope, independent manual match remains usable", async () => {
  const f = await fixture(), {t, interest} = f;
  const ids = await t.run(async ctx => {
    const original = (await ctx.db.get(interest))!;
    const alias = await ctx.db.insert("interests", {fromRegistrationId: f.sister, toRegistrationId: f.male, eventId: f.event, source: "platform_submission", status: "active", visibility: "admin_actionable", canonicalInterestId: interest, createdAt: Date.now(), updatedAt: Date.now()});
    const match = await ctx.db.insert("matches", {maleRegistrationId: f.male, femaleRegistrationId: f.sister, interestType: "mutual_interest", initiatedBy: "admin_recommendation", status: "contact_shared", contactGate: "contacts_released", matchmakerPresentedAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now()});
    await ctx.db.insert("profileShares", {ownerRegistrationId: f.male, recipientRegistrationId: f.sister, matchId: match, includeImages: false, shareToken: "manual", status: "shared", createdAt: Date.now(), updatedAt: Date.now()});
    await ctx.db.patch(f.event, {visibility: "selected", selectedApplicantIds: []});
    return {alias, original};
  });
  expect(await t.run(async ctx => relationshipEventAccess(ctx, (await ctx.db.get(ids.alias))!))).toBe(false);
  expect(await t.query(api.profileShares.getByShareToken, {shareToken: "manual"})).toBeTruthy();
  await t.run(ctx => ctx.db.patch(interest, {status: "closed"}));
  const dashboard = await t.query(api.applicantInterests.getDashboard, {sessionHash: "male"});
  expect(JSON.stringify(dashboard)).not.toContain("SECRET");
});
test("owned pending withdrawal remains permitted after removal, cross-user withdrawal denied", async () => {
  const f = await fixture(), {t, interest} = f;
  await t.run(async ctx => {
    await ctx.db.patch(f.flow, {flowStatus: "awaiting_inbound_response", recipientDecision: "pending", bioVisibleAt: undefined});
    await ctx.db.patch(f.event, {visibility: "selected", selectedApplicantIds: []});
  });
  await expect(t.mutation(api.applicantInterests.withdrawOutbound, {sessionHash: "female", interestId: interest})).rejects.toThrow("belong");
  await t.mutation(api.applicantInterests.withdrawOutbound, {sessionHash: "male", interestId: interest});
  expect((await t.run(ctx => ctx.db.get(interest)))?.status).toBe("withdrawn");
});
