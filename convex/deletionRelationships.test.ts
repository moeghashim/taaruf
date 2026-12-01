import { expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { modules } from "./test.setup";
import type { Id } from "./_generated/dataModel";
import { deletedApplicantProjection, planRelationshipDeletion, type RelationshipInventory } from "./deletionRelationships";

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const person = { name: "Synthetic", email: "synthetic@example.invalid", phone: "555", age: 30, gender: "male" as const, maritalStatus: "single", education: "bachelor", job: "private", status: "pending" as const, createdAt: 1 };
    const target = await ctx.db.insert("registrations", person);
    const other = await ctx.db.insert("registrations", { ...person, email: "other@example.invalid" });
    const event = await ctx.db.insert("events", { title: "Synthetic", eventCode: "synthetic", eventMonth: "2026-12", series: "synthetic", location: "synthetic", startsAt: 1, endsAt: 2, status: "completed", maleCapacity: 1, femaleCapacity: 1, createdAt: 1, updatedAt: 1 });
    const interest = await ctx.db.insert("interests", { fromRegistrationId: target, toRegistrationId: other, eventId: event, source: "admin_entered", status: "active", visibility: "admin_actionable", createdAt: 1, updatedAt: 1, femaleWorkflow: { state: "contacts_released", reviewTokenHash: "secret" } });
    const match = await ctx.db.insert("matches", { maleRegistrationId: target, femaleRegistrationId: other, interestId: interest, interestType: "mutual_interest", status: "contact_shared", contactGate: "contacts_released", adminReleasedAt: 1, femaleFollowup: { authorRegistrationId: other, status: "contact_made", updatedAt: 1 }, createdAt: 1, updatedAt: 1 });
    const flow = await ctx.db.insert("interestFlows", { interestId: interest, fromRegistrationId: target, toRegistrationId: other, flowStatus: "contact_shared", recipientDecision: "accepted", requesterFinalApproval: "approved", recipientFinalApproval: "approved", photoDecision: "approved", photosVisibleAt: 1, contactSharedAt: 1, createdAt: 1, updatedAt: 1 });
    const share = await ctx.db.insert("profileShares", { ownerRegistrationId: target, recipientRegistrationId: other, includeImages: true, status: "shared", shareToken: "secret", matchId: match, createdAt: 1, updatedAt: 1 });
    return { target, other, interest, match, flow, share };
  });
  const inventory = async (): Promise<RelationshipInventory> => t.run(async ctx => ({
    interests: await ctx.db.query("interests").collect(), matches: await ctx.db.query("matches").collect(),
    interestFlows: await ctx.db.query("interestFlows").collect(), profileShares: await ctx.db.query("profileShares").collect(),
    interestFlowEvents: await ctx.db.query("interestFlowEvents").collect(),
  }));
  return { t, ...ids, inventory };
}

test("schema-valid closure preserves counterpart and revokes capabilities, without side effects", async () => {
  const s = await setup();
  const before = await s.t.run(ctx => ctx.db.get(s.other));
  const snapshot = await s.inventory();
  const frozen = JSON.stringify(snapshot);
  const p = planRelationshipDeletion(s.target, snapshot, 10);
  expect(JSON.stringify(snapshot)).toBe(frozen);
  expect(p.blockers).toEqual([]);
  expect(p.patches).toHaveLength(3);
  expect(p.deletes).toEqual([{ table: "profileShares", id: s.share }]);
  await s.t.run(async ctx => {
    for (const patch of p.patches) await ctx.db.patch(patch.id, patch.fields);
    for (const deletion of p.deletes) await ctx.db.delete(deletion.id);
  });
  expect(await s.t.run(ctx => ctx.db.get(s.other))).toEqual(before);
  expect(await s.t.run(ctx => ctx.db.get(s.share))).toBeNull();
  const match = await s.t.run(ctx => ctx.db.get(s.match));
  expect(match).toMatchObject({ status: "closed", femaleFollowup: { authorRegistrationId: s.other } });
  expect(match?.contactGate).toBeUndefined();
  expect((await s.t.run(ctx => ctx.db.get(s.interest)))?.femaleWorkflow).toBeUndefined();
  expect((await s.t.run(ctx => ctx.db.get(s.flow)))?.photosVisibleAt).toBeUndefined();
  expect(await s.t.run(ctx => ctx.db.query("matchmakerNotifications").collect())).toEqual([]);
  expect(await s.t.run(ctx => ctx.db.query("contactReleaseEmails").collect())).toEqual([]);
});

for (const field of ["notes", "inboundInterestNotificationError", "declineNotificationError"] as const) test("mixed interest text fails closed: " + field, async () => {
  const s = await setup();
  await s.t.run(ctx => ctx.db.patch(s.interest, { [field]: "Counterpart and deleted applicant private text" }));
  const p = planRelationshipDeletion(s.target, await s.inventory(), 10);
  expect(p.blockers).toContain("interests: mixed free text requires reconciliation");
  expect(p.patches).toEqual([]);
  expect(p.deletes).toEqual([]);
});

test("free text events, including eventType, are not guessed or erased", async () => {
  const s = await setup();
  await s.t.run(ctx => ctx.db.insert("interestFlowEvents", { interestId: s.interest, interestFlowId: s.flow, actor: "system", eventType: "arbitrary-private-text", createdAt: 1 }));
  const p = planRelationshipDeletion(s.target, await s.inventory(), 10);
  expect(p.blockers).toContain("interestFlowEvents: mixed free text requires reconciliation");
  expect(p.patches).toEqual([]);
  expect(p.deletes).toEqual([]);
});

test("cross-pair links block rather than modifying unrelated people", async () => {
  const s = await setup();
  await s.t.run(ctx => ctx.db.patch(s.share, { ownerRegistrationId: s.other, recipientRegistrationId: s.other }));
  const p = planRelationshipDeletion(s.target, await s.inventory(), 10);
  expect(p.blockers).toContain("profileShares: cross-pair dependency requires reconciliation");
  expect(p.patches).toEqual([]);
  expect(p.deletes).toEqual([]);
});

test("deleted projection requires exact provenance and discloses no identifiers or ledger fields", () => {
  const id = "target" as Id<"registrations">;
  expect(deletedApplicantProjection(id, null)).toBeNull();
  expect(deletedApplicantProjection(id, { registrationId: "other" as Id<"registrations"> })).toBeNull();
  const ledger = { registrationId: id, fingerprint: "private", applicantNumber: 77, confirmation: "private" };
  expect(deletedApplicantProjection(id, ledger)).toEqual({ kind: "deleted", name: "Deleted applicant", canViewProfile: false, canViewPhotos: false, canContact: false, canMatch: false });
});

test("invalid closure time is rejected", () => {
  const empty = { interests: [], matches: [], profileShares: [], interestFlows: [], interestFlowEvents: [] };
  expect(() => planRelationshipDeletion("target" as Id<"registrations">, empty, NaN)).toThrow("Invalid closure time");
});

test('outward links and same-target different-counterpart links fail closed',async()=>{
 const s=await setup();
 await s.t.run(ctx=>ctx.db.patch(s.match,{femaleRegistrationId:s.target}));
 const p=planRelationshipDeletion(s.target,await s.inventory(),10);
 expect(p.blockers.join()).toContain('outward interest');
 expect(p.patches).toEqual([]);
});
test('disclosure-dependent private inbound closure requires reconciliation',async()=>{
 const s=await setup();await s.t.run(ctx=>ctx.db.patch(s.interest,{visibility:'internal_only'}));
 expect(planRelationshipDeletion(s.target,await s.inventory(),10).blockers.join()).toContain('historical disclosure');
});
