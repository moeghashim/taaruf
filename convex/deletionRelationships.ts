import type { Doc, Id } from "./_generated/dataModel";

/** Pure planning only: no endpoint, database writes, matching, scheduling or mail.
 * The caller must inventory ALL tables, reconcile send/audit dependencies, check
 * the unchanged permanentDeletionReleaseGate, and apply atomically. This module
 * is not authorization and must never be used to bypass those blockers.
 */
export type RelationshipInventory = {
  interests: readonly Doc<"interests">[];
  matches: readonly Doc<"matches">[];
  profileShares: readonly Doc<"profileShares">[];
  interestFlows: readonly Doc<"interestFlows">[];
  interestFlowEvents: readonly Doc<"interestFlowEvents">[];
};
type Table = keyof RelationshipInventory;
type Patch = { [T in Table]: { table: T; id: Id<T>; fields: Partial<Omit<Doc<T>, "_id" | "_creationTime">> } }[Table];
type Delete = { [T in Table]: { table: T; id: Id<T> } }[Table];
export type RelationshipDeletionPlan = {
  patches: Patch[];
  deletes: Delete[];
  blockers: string[];
  /** Internal dependency keys, NOT a public projection. */
  affectedInterestIds: Id<"interests">[];
  affectedMatchIds: Id<"matches">[];
};

/** Only a verified deletion ledger entry permits a deleted projection. Missing
 * registration alone is not provenance. Never spread a ledger or profile here.
 * Authenticate/authorize the viewer's relationship BEFORE calling this helper.
 */
export function deletedApplicantProjection(
  registrationId: Id<"registrations">,
  tombstone: Pick<Doc<"deletedApplicants">, "registrationId"> | null,
) {
  if (!tombstone || tombstone.registrationId !== registrationId) return null;
  return { kind: "deleted" as const, name: "Deleted applicant" as const,
    canViewProfile: false as const, canViewPhotos: false as const,
    canContact: false as const, canMatch: false as const };
}

/** Existing mandatory participant IDs are retained as opaque tombstone links.
 * No replacement registration is created and no counterpart profile is patched.
 * Mixed free text blocks the ENTIRE plan rather than guessing whose data it is.
 * All five arrays must be complete, bounded snapshot inventories; caller owns
 * snapshot completeness and preview fingerprint checking.
 */
export function planRelationshipDeletion(
  target: Id<"registrations">,
  inventory: RelationshipInventory,
  now: number,
): RelationshipDeletionPlan {
  if (!Number.isFinite(now) || now < 0) throw new Error("Invalid closure time");
  const blockers = new Set<string>();
  const patches: Patch[] = [];
  const deletes: Delete[] = [];
  const interests = inventory.interests.filter(r => r.fromRegistrationId === target || r.toRegistrationId === target);
  const matches = inventory.matches.filter(r => r.maleRegistrationId === target || r.femaleRegistrationId === target);
  const interestIds = new Set(interests.map(r => r._id));
  const matchIds = new Set(matches.map(r => r._id));
  const linked = (r: { interestId?: Id<"interests">; matchId?: Id<"matches"> }) =>
    !!((r.interestId && interestIds.has(r.interestId)) || (r.matchId && matchIds.has(r.matchId)));
  const flows = inventory.interestFlows.filter(r => r.fromRegistrationId === target || r.toRegistrationId === target || interestIds.has(r.interestId));
  const flowIds = new Set(flows.map(r => r._id));
  // Inconsistent cross-pair links require review, never propagation to a third party.
  for (const row of inventory.interests) {
    if (!interestIds.has(row._id) && ((row.matchId && matchIds.has(row.matchId)) || (row.canonicalInterestId && interestIds.has(row.canonicalInterestId)))) blockers.add("interests: cross-pair dependency requires reconciliation");
  }
  for (const row of inventory.matches) {
    if (!matchIds.has(row._id) && linked(row)) blockers.add("matches: cross-pair dependency requires reconciliation");
  }
  const mixed = (table: Table, values: unknown[]) => {
    if (values.some(value => typeof value === "string" && value.length > 0)) blockers.add(table + ": mixed free text requires reconciliation");
  };
  for (const r of interests) {
    if (r.visibility === "internal_only" && r.femaleWorkflow?.reviewTokenHash) blockers.add("interests: historical disclosure marker requires reconciliation");
    if (r.matchId && !matches.some(m => m._id === r.matchId && new Set([m.maleRegistrationId, m.femaleRegistrationId]).has(r.fromRegistrationId) && new Set([m.maleRegistrationId, m.femaleRegistrationId]).has(r.toRegistrationId))) blockers.add("interests: outward match dependency requires reconciliation");
    if (r.canonicalInterestId && !interests.some(i => i._id === r.canonicalInterestId && i.fromRegistrationId === r.fromRegistrationId && i.toRegistrationId === r.toRegistrationId)) blockers.add("interests: outward canonical dependency requires reconciliation");
    mixed("interests", [r.notes, r.inboundInterestNotificationError, r.declineNotificationError, r.testReset?.reason]);
    patches.push({ table: "interests", id: r._id, fields: {
      status: "closed", updatedAt: now,
      femaleWorkflow: undefined, senderPhotoConsent: undefined,
      senderPhotoConsentRevokedAt: now,
    } });
  }
  for (const r of matches) {
    if (r.interestId && !interests.some(i => i._id === r.interestId && new Set([r.maleRegistrationId,r.femaleRegistrationId]).has(i.fromRegistrationId) && new Set([r.maleRegistrationId,r.femaleRegistrationId]).has(i.toRegistrationId))) blockers.add("matches: outward interest dependency requires reconciliation");
    mixed("matches", [r.adminNotes, r.closedReason, r.matchNotificationError, r.contactSharedNotificationError]);
    patches.push({ table: "matches", id: r._id, fields: {
      status: "closed", updatedAt: now, followUpNeeded: false, followUpAt: undefined,
      contactGate: undefined, adminReleasedAt: undefined,
      maleMatchmakerApprovalAt: undefined, femaleMatchmakerApprovalAt: undefined,
      maleFollowup: r.maleFollowup?.authorRegistrationId === target ? undefined : r.maleFollowup,
      femaleFollowup: r.femaleFollowup?.authorRegistrationId === target ? undefined : r.femaleFollowup,
    } });
  }
  for (const r of flows) {
    if (r.fromRegistrationId !== target && r.toRegistrationId !== target) blockers.add("interestFlows: cross-pair dependency requires reconciliation");
    if (!interests.some(i => i._id === r.interestId && i.fromRegistrationId === r.fromRegistrationId && i.toRegistrationId === r.toRegistrationId)) blockers.add("interestFlows: outward interest dependency requires reconciliation");
    mixed("interestFlows", [r.closedReason, r.finalApprovalNotificationError]);
    patches.push({ table: "interestFlows", id: r._id, fields: {
      flowStatus: "closed", updatedAt: now, photoDecision: "declined",
      requesterFinalApproval: "declined", recipientFinalApproval: "declined",
      bioVisibleAt: undefined, photosVisibleAt: undefined, contactSharedAt: undefined,
      photoRequestedByRegistrationId: undefined, photoRequestedAt: undefined,
      keepOpenExpiresAt: undefined,
    } });
  }
  for (const r of inventory.profileShares) {
    if (r.ownerRegistrationId !== target && r.recipientRegistrationId !== target && !linked(r)) continue;
    if (r.ownerRegistrationId !== target && r.recipientRegistrationId !== target) blockers.add("profileShares: cross-pair dependency requires reconciliation");
    mixed("profileShares", [r.adminNotes, r.responseNote]);
    // Delete bearer capabilities instead of retaining token-shaped tombstones.
    deletes.push({ table: "profileShares", id: r._id });
  }
  for (const r of inventory.interestFlowEvents) {
    if (r.actorRegistrationId !== target && !interestIds.has(r.interestId) && !flowIds.has(r.interestFlowId)) continue;
    // eventType is also an unrestricted string; even seemingly benign values
    // cannot be assumed identity-free without an independently reviewed allowlist.
    mixed("interestFlowEvents", [r.message, r.eventType]);
    deletes.push({ table: "interestFlowEvents", id: r._id });
  }
  return { patches: blockers.size ? [] : patches, deletes: blockers.size ? [] : deletes,
    blockers: [...blockers].sort(), affectedInterestIds: [...interestIds], affectedMatchIds: [...matchIds] };
}
