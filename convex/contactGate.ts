import { preserveFinalApprovalHistory } from "./finalApprovalHistory";
import { hasConnectionFinalConsent, hasCurrentMatchConsent, hasCurrentFinalConsent, reserve, matchHoldStatus, assertConnectionAvailable, conflictingCommitment } from "./finalCommitment";
import { relationshipEventAccess, requireRelationshipEventAccess } from "./eventRelationshipAccess";
import { isManualMatchDraft } from "../src/lib/manual-match-draft";
import { hasBlockingMatch } from "./matchAvailability";
import { enqueueReleasedContacts } from "./contactReleaseEmail";
import { assertCanonicalAction } from "./reciprocalConnection";
import { isSecurityRetired } from "./registrationSecurity";
import { assertNotArchived } from "./archiveRules";
import { sisterActivation } from "./sisterConfirmationActivation";
import { deliveryAuthorized, reviewActivation } from "./brotherReviewActivation";
import { deliveryConfig } from "./femaleWorkflowDelivery";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
type ReadCtx = MutationCtx | QueryCtx;
/** Shared outbox retains its original table name for compatibility. */
export async function enqueueContactDelivery(ctx: MutationCtx, interestId: Id<"interests">, recipientId: Id<"registrations">, kind: Doc<"femaleWorkflowDeliveries">["kind"]) {
  const source = await ctx.db.get(interestId);
  if (!source) throw new Error("Interest unavailable");
  await requireRelationshipEventAccess(ctx, source);
  await assertCanonicalAction(ctx, source);
  assertNotArchived(await ctx.db.get(source.fromRegistrationId));
  assertNotArchived(await ctx.db.get(source.toRegistrationId));
  const key = interestId + ":" + kind + ":" + recipientId;
  if (await ctx.db.query("femaleWorkflowDeliveries").withIndex("by_key", q => q.eq("key", key)).unique()) return;
  const createdAt = Date.now();
  const reviewActivationAt = kind === "brother_review" ? await reviewActivation(ctx) : null;
  const sisterActivationAt = kind === "sister_confirmation" ? await sisterActivation(ctx) : null;
  const interest = kind === "sister_confirmation" ? await ctx.db.get(interestId) : null;
  const authorized = await deliveryAuthorized(ctx, { kind, createdAt, reviewActivationAt: reviewActivationAt ?? undefined, sisterActivationAt: sisterActivationAt ?? undefined });
  const recipient = ["brother_review", "sister_confirmation"].includes(kind) ? await ctx.db.get(recipientId) : null;
  const ready = kind === "contacts_ready" && process.env.CONTACT_RELEASE_EMAIL_ENABLED === "true" ? false : !["brother_review", "sister_confirmation"].includes(kind) || (authorized && !!recipient && !!deliveryConfig(recipient.email));
  // Record ineligible shares too: reissue must not turn a preactivation share into a future send.
  await ctx.db.insert("femaleWorkflowDeliveries", { interestId, recipientId, kind, key, status: ready ? "pending" : "failed", attempts: 0, nextAttemptAt: createdAt, createdAt, ...(kind === "sister_confirmation" ? { sisterAcceptedAt: interest?.femaleWorkflow?.brotherAcceptedAt, sisterRecipientEmail: recipient?.email } : {}), ...(ready && sisterActivationAt !== null ? { sisterActivationAt } : {}), ...(ready && reviewActivationAt !== null ? { reviewActivationAt } : {}), ...(ready ? {} : { error: "Review notification not activated/configured at share time; no backfill" }) });
}
/** Validate both directions of the link before trusting any consent metadata. */
export function assertMatchInterest(match: Doc<"matches">, interest: Doc<"interests">) {
  const { fromRegistrationId: from, toRegistrationId: to } = interest;
  if (from === to || match.maleRegistrationId === match.femaleRegistrationId ||
      interest.matchId !== match._id ||
      !((from === match.maleRegistrationId && to === match.femaleRegistrationId) ||
        (from === match.femaleRegistrationId && to === match.maleRegistrationId))) {
    throw new Error("Linked pair mismatch");
  }
}
export async function linkedFlows(ctx: ReadCtx, interest: Doc<"interests">) {
  assertNotArchived(await ctx.db.get(interest.fromRegistrationId));
  assertNotArchived(await ctx.db.get(interest.toRegistrationId));
  if (interest.fromRegistrationId === interest.toRegistrationId) throw new Error("Linked pair mismatch");
  let eventId = interest.eventId;
  if (interest.matchId) {
    const match = await ctx.db.get(interest.matchId);
    if (!match) throw new Error("Linked match missing");
    if (match.closedReason === "participant_archived") throw new Error("Match is not active");
    assertMatchInterest(match, interest);
    const primary = match.interestId ? await ctx.db.get(match.interestId) : null;
    if (!primary) throw new Error("Linked interest missing");
    assertMatchInterest(match, primary);
    eventId = primary.eventId;
  }
  const interests = interest.matchId ? await ctx.db.query("interests").withIndex("by_matchId", q => q.eq("matchId", interest.matchId)).collect() : [interest];
  const flows = [];
  for (const row of interests) {
    if (row.eventId !== eventId) throw new Error("Linked event mismatch");
    if (row.testReset || ["closed", "declined", "withdrawn"].includes(row.status)) throw new Error("Interest is no longer active");
    if (row.fromRegistrationId === row.toRegistrationId) throw new Error("Linked pair mismatch");
    if (!([interest.fromRegistrationId, interest.toRegistrationId].includes(row.fromRegistrationId) && [interest.fromRegistrationId, interest.toRegistrationId].includes(row.toRegistrationId))) throw new Error("Linked pair mismatch");
    const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", row._id)).unique();
    if (!flow) throw new Error("Linked flow missing; explicit consent required");
    if (flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId) throw new Error("Linked flow identity mismatch");
    if (flow.closedReason === "participant_archived" || ["closed", "declined"].includes(flow.flowStatus)) throw new Error("Interest is no longer active");
    flows.push(flow);
  }
  return flows;
}
export async function queuePendingReview(ctx: MutationCtx, matchId: Id<"matches">) {
  const match = await ctx.db.get(matchId);
  if (!match?.interestId || match.testResetAt || ["closed", "declined", "paused"].includes(match.status)) throw new Error("Match is not active");
  const interest = await ctx.db.get(match.interestId);
  if (!interest) throw new Error("Linked interest missing");
  assertMatchInterest(match, interest);
  const flows = await linkedFlows(ctx, interest);
  if (flows.some(f => f.requesterFinalApproval !== "approved" || f.recipientFinalApproval !== "approved")) throw new Error("Both applicants must give final approval");
  if (match.status === "contact_shared" || match.contactGate === "contacts_released") return;
  await ctx.db.patch(matchId, { status: "reviewing", contactGate: "pending_admin_approval", updatedAt: Date.now() });
  for (const id of [match.maleRegistrationId, match.femaleRegistrationId]) await enqueueContactDelivery(ctx, match.interestId, id, "pending_review");
}
/** Preserve disclosure history, but never treat archive-closed history as access. */
export async function contactsVisible(ctx: ReadCtx, interest: Doc<"interests">, flow: Doc<"interestFlows"> | null) {
  if (interest.canonicalInterestId || !await relationshipEventAccess(ctx, interest)) return false;
  if (!flow?.contactSharedAt || flow.closedReason === "participant_archived" || ["closed", "declined"].includes(flow.flowStatus)) return false;
  const from = await ctx.db.get(interest.fromRegistrationId);
  const to = await ctx.db.get(interest.toRegistrationId);
  if (!from || !to || (from.archivedAt !== undefined || isSecurityRetired(from)) || (to.archivedAt !== undefined || isSecurityRetired(to))) return false;
  if ([from, to].some(person => person.lastRestoredArchivedAt !== undefined && interest.createdAt <= person.lastRestoredArchivedAt)) return false;
  const match = interest.matchId ? await ctx.db.get(interest.matchId) : null;
  if (interest.matchId) {
    if (!match || match.testResetAt !== undefined) return false;
    try { assertMatchInterest(match, interest); await linkedFlows(ctx, interest); } catch { return false; }
  }
  return !match?.contactGate || match.contactGate === "contacts_released";
}
export async function deliveryParticipants(ctx: ReadCtx, interestId: Id<"interests">) {
  const interest = await ctx.db.get(interestId);
  if (!interest || interest.testReset || ["closed", "declined", "withdrawn"].includes(interest.status)) throw new Error("Unavailable");
  await requireRelationshipEventAccess(ctx, interest);
  const match = interest.matchId ? await ctx.db.get(interest.matchId) : null;
  if (!match || match.testResetAt || ["closed", "declined"].includes(match.status)) throw new Error("Unavailable");
  assertMatchInterest(match, interest);
  await linkedFlows(ctx, interest);
  const sister = await ctx.db.get(match.femaleRegistrationId);
  const brother = await ctx.db.get(match.maleRegistrationId);
  if (!sister || !brother || sister.status !== "approved" || brother.status !== "approved") throw new Error("Unavailable");
  return { sister, brother, workflow: { state: match.contactGate } };
}

export async function assertParticipantsAvailable(ctx: ReadCtx, maleId: Id<"registrations">, femaleId: Id<"registrations">, except?: Id<"matches">) {
  const selected = except ? await ctx.db.get(except) : null;
  if (selected && await matchHoldStatus(ctx, selected)) throw new Error("Connection is on hold");
  if (await conflictingCommitment(ctx, [maleId, femaleId], selected?.interestId, except)) throw new Error("Connection is on hold");
  const male = await ctx.db.get(maleId);
  const female = await ctx.db.get(femaleId);
  if (!male || !female || maleId === femaleId || male.gender !== "male" || female.gender !== "female") throw new Error("Linked pair mismatch");
  for (const person of [male, female]) {
    assertNotArchived(person);
    if (person.status !== "approved") throw new Error("Both applicants must be approved");
    if (await hasBlockingMatch(ctx, person, except)) throw new Error("Applicant already has an active match");
  }
  return { male, female };
}

/** Include inactive rows as negative provenance only, never as reusable consent. */
async function pairHistory(ctx: ReadCtx, interest: Doc<"interests">) {
  const rows: Doc<"interests">[] = [];
  for (const [from, to] of [[interest.fromRegistrationId, interest.toRegistrationId], [interest.toRegistrationId, interest.fromRegistrationId]]) {
    const direction = await ctx.db.query("interests").withIndex("by_fromRegistrationId_and_toRegistrationId_and_eventId", q => q.eq("fromRegistrationId", from).eq("toRegistrationId", to).eq("eventId", interest.eventId)).take(1001);
    if (direction.length > 1000) throw new Error("Pair history requires manual review");
    rows.push(...direction);
  }
  return rows;
}

/** Two platform submissions are independent expressions, even after one is
 * shared. Only explicit canonicalization or an existing common match authorizes
 * pooling them. New explicit consent never pools independent origins. */
function sharesConsentScope(source: Doc<"interests">, row: Doc<"interests">) {
  if (source._id === row._id) return true;
  if (source.matchId && source.matchId === row.matchId) return true;
  if ((source.canonicalInterestId ?? source._id) === (row.canonicalInterestId ?? row._id)) return true;
  return false; // Independent directional expressions never pool new consent.
}

export async function pairFlows(ctx: ReadCtx, interest: Doc<"interests">) {
  assertNotArchived(await ctx.db.get(interest.fromRegistrationId));
  assertNotArchived(await ctx.db.get(interest.toRegistrationId));
  if (interest.testReset || ["closed", "declined", "withdrawn"].includes(interest.status)) throw new Error("Interest is no longer active");
  if (interest.fromRegistrationId === interest.toRegistrationId) throw new Error("Linked pair mismatch");
  const rows = (await pairHistory(ctx, interest)).filter(row => sharesConsentScope(interest, row));
  const result = [];
  for (const row of rows) {
    if (row._id !== interest._id && row.finalHoldAt !== undefined) continue;
    if (row.testReset || ["closed", "declined", "withdrawn"].includes(row.status) || (row.femaleWorkflow && ["declined", "revoked"].includes(row.femaleWorkflow.state))) continue;
    const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", row._id)).unique();
    if (!flow) throw new Error("Linked flow missing; explicit consent required");
    if (flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId) throw new Error("Linked flow identity mismatch");
    if (flow.closedReason === "participant_archived" || ["closed", "declined"].includes(flow.flowStatus)) throw new Error("Interest is no longer active");
    if (row.matchId) {
      const match = await ctx.db.get(row.matchId);
      if (!match) throw new Error("Linked match missing");
      assertMatchInterest(match, row);
      await linkedFlows(ctx, row);
      if (match.closedReason === "participant_archived" || match.testResetAt !== undefined || ["closed", "declined", "paused"].includes(match.status)) throw new Error("Match is not active");
    }
    result.push({ interest: row, flow });
  }
  if (new Set(result.flatMap(r => r.interest.matchId ? [r.interest.matchId] : [])).size > 1) throw new Error("Linked match mismatch");
  return result;
}

/** Provenance belongs only to the source explicit action, never propagated flags. */
export async function recordPairApproval(ctx: MutationCtx, interest: Doc<"interests">, actorId: Id<"registrations">, approved: boolean, confirmationAcknowledged?: boolean) {
  await requireRelationshipEventAccess(ctx, interest);
  await assertCanonicalAction(ctx, interest);
  if (![interest.fromRegistrationId, interest.toRegistrationId].includes(actorId)) throw new Error("Unauthorized");
  const rows = await pairFlows(ctx, interest);
  // Linked legacy pending-final rows are official connections too. Validate their
  // provenance above, then require the official close route rather than leaving
  // a live match attached to a declined interest.
  if (!approved && rows.some(r => r.interest.matchId)) throw new Error("Close or pause the official connection instead");
  const source = rows.find(r => r.interest._id === interest._id);
  if (!source) throw new Error("Interest unavailable");
  const now = Date.now();
  const requester = source.flow.fromRegistrationId === actorId;
  const previous = requester ? source.flow.requesterFinalApproval : source.flow.recipientFinalApproval;
  const currentConsent = await hasConnectionFinalConsent(ctx, interest, source.flow, actorId);
  if (previous === "declined" || (currentConsent && !approved)) throw new Error("Final approval has already been recorded for this interest");
  if (approved) {
    if (!currentConsent) {
      const finalAt = await reserve(ctx, actorId, { interest }, confirmationAcknowledged);
      await preserveFinalApprovalHistory(ctx, interest, source.flow, requester ? {requesterFinalApprovalAt: finalAt, requesterExplicitFinalAt: finalAt} : {recipientFinalApprovalAt: finalAt, recipientExplicitFinalAt: finalAt}, "explicit_confirmation", actorId);
      await ctx.db.patch(source.flow._id, {
        ...(requester ? { requesterFinalApproval: "approved" as const, requesterFinalApprovalAt: finalAt, requesterExplicitFinalAt: finalAt } : { recipientFinalApproval: "approved" as const, recipientFinalApprovalAt: finalAt, recipientExplicitFinalAt: finalAt }), updatedAt: now,
      });
      await ctx.db.insert("interestFlowEvents", { interestFlowId: source.flow._id, interestId: interest._id, actor: "applicant", actorRegistrationId: actorId, eventType: "explicit_final_approval_given", createdAt: finalAt });
    }
    return await joinApprovedPair(ctx, interest);
  }
  for (const {interest: row, flow} of rows) {
    await preserveFinalApprovalHistory(ctx, row, flow, flow.fromRegistrationId === actorId ? {requesterFinalApprovalAt: now} : {recipientFinalApprovalAt: now}, "final_decline", actorId);
    await ctx.db.patch(flow._id, { ...(flow.fromRegistrationId === actorId ? { requesterFinalApproval: "declined" as const, requesterFinalApprovalAt: now } : { recipientFinalApproval: "declined" as const, recipientFinalApprovalAt: now }), flowStatus: "declined", updatedAt: now });
    await ctx.db.patch(row._id, { status: "declined", adminStatus: "declined", ...(row.femaleWorkflow ? { femaleWorkflow: { ...row.femaleWorkflow, state: "declined" as const } } : {}), updatedAt: now });
    await ctx.db.insert("interestFlowEvents", { interestFlowId: flow._id, interestId: row._id, actor: "applicant", actorRegistrationId: actorId, eventType: "final_approval_declined", createdAt: now });
  }
  return null;
}

/** Old final events were propagated. Acceptance-time male events are ambiguous
 * even on reciprocal rows; retain them as history, not consent for a new join. */
async function pairDecisions(ctx: ReadCtx, rows: Awaited<ReturnType<typeof pairFlows>>) {
  const decisions = new Map<Id<"registrations">, number>();
  if (rows.some(({flow}) => flow.requesterFinalApproval === "declined" || flow.recipientFinalApproval === "declined")) return decisions;
  for (const {interest, flow} of rows) {
    if (await hasCurrentFinalConsent(ctx, interest, flow, flow.fromRegistrationId)) decisions.set(flow.fromRegistrationId, flow.requesterExplicitFinalAt!);
    if (await hasCurrentFinalConsent(ctx, interest, flow, flow.toRegistrationId)) decisions.set(flow.toRegistrationId, flow.recipientExplicitFinalAt!);
  }
  return decisions;
}

export type ApplicantApprovalNote = "both_approved" | "awaiting_sister" | "awaiting_brother" | null;

/** Read-only, fail-closed projection of canonical final consent, never queue state. */
export async function applicantApprovalNote(ctx: ReadCtx, interest: Doc<"interests">, viewerId: Id<"registrations">): Promise<ApplicantApprovalNote> {
  if (interest.adminStatus === "declined" || interest.canonicalInterestId || ["queued", "deferred"].includes(interest.status) || ![interest.fromRegistrationId, interest.toRegistrationId].includes(viewerId)) return null;
  try {
    await assertCanonicalAction(ctx, interest);
    const rows = await pairFlows(ctx, interest);
    const source = rows.find(row => row.interest._id === interest._id);
    if (!source || await contactsVisible(ctx, interest, source.flow)) return null;
    const from = await ctx.db.get(interest.fromRegistrationId);
    const to = await ctx.db.get(interest.toRegistrationId);
    if (!from || !to || [from, to].some(person => person.lastRestoredArchivedAt !== undefined && interest.createdAt <= person.lastRestoredArchivedAt)) return null;
    const maleId = from.gender === "male" ? from._id : to._id;
    const femaleId = from.gender === "female" ? from._id : to._id;
    if (await conflictingCommitment(ctx, [maleId, femaleId], interest._id, interest.matchId)) return null;
    for (const p of [from, to]) if (await hasBlockingMatch(ctx, p, interest.matchId)) return null;
    const decisions = await pairDecisions(ctx, rows);
    if (!decisions.has(viewerId)) return null;
    const otherId = viewerId === from._id ? to._id : from._id;
    return decisions.has(otherId) ? "both_approved" : otherId === femaleId ? "awaiting_sister" : "awaiting_brother";
  } catch { return null; }
}

export type ConnectionNotice = "paused" | "closed" | "unavailable" | "unconfirmed" | "released";
/** Status only; never disclose why another participant is unavailable. */
export async function applicantConnectionNotice(ctx: ReadCtx, interest: Doc<"interests">, viewerId: Id<"registrations">): Promise<ConnectionNotice | null> {
  if (![interest.fromRegistrationId, interest.toRegistrationId].includes(viewerId) || interest.canonicalInterestId) return null;
  if (interest.adminStatus === "declined" || interest.testReset || ["closed", "declined", "withdrawn"].includes(interest.status) || ["declined", "revoked"].includes(interest.femaleWorkflow?.state ?? "")) return "closed";
  const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", interest._id)).unique();
  if (!flow || flow.fromRegistrationId !== interest.fromRegistrationId || flow.toRegistrationId !== interest.toRegistrationId) return "unconfirmed";
  if (["closed", "declined"].includes(flow.flowStatus) || flow.requesterFinalApproval === "declined" || flow.recipientFinalApproval === "declined") return "closed";
  if (interest.matchId) {
    const match = await ctx.db.get(interest.matchId);
    if (!match) return "unconfirmed";
    try { assertMatchInterest(match, interest); } catch { return "unconfirmed"; }
    if (match.testResetAt !== undefined || ["closed", "declined"].includes(match.status)) return "closed";
    if (match.status === "paused") return "paused";
  }
  if (await contactsVisible(ctx, interest, flow)) return "released";
  const from = await ctx.db.get(interest.fromRegistrationId), to = await ctx.db.get(interest.toRegistrationId);
  if (!from || !to) return "unconfirmed";
  if (await conflictingCommitment(ctx, [from._id, to._id], interest._id, interest.matchId)) return "unavailable";
  try { for (const p of [from, to]) if (await hasBlockingMatch(ctx, p, interest.matchId)) throw new Error("Unavailable"); }
  catch { return "unavailable"; }
  const own = viewerId === flow.fromRegistrationId ? flow.requesterFinalApproval : flow.recipientFinalApproval;
  return own === "approved" && !await applicantApprovalNote(ctx, interest, viewerId) ? "unconfirmed" : null;
}

export async function joinApprovedPair(ctx: MutationCtx, interest: Doc<"interests">) {
  await assertCanonicalAction(ctx, interest);
  await assertConnectionAvailable(ctx, interest);
  const rows = await pairFlows(ctx, interest);
  const decisions = await pairDecisions(ctx, rows);
  if (!decisions.has(interest.fromRegistrationId) || !decisions.has(interest.toRegistrationId)) return null;
  let matchId = rows.find(r => r.interest.matchId)?.interest.matchId;
  const from = await ctx.db.get(interest.fromRegistrationId);
  const to = await ctx.db.get(interest.toRegistrationId);
  if (!from || !to) throw new Error("Applicants unavailable");
  const maleId = from.gender === "male" ? from._id : to._id;
  const femaleId = from.gender === "female" ? from._id : to._id;
  if (!matchId) {
    for (const p of [from, to]) {
      assertNotArchived(p);
      if (p.status !== "approved") throw new Error("Both applicants must be approved");
      if (await hasBlockingMatch(ctx, p)) throw new Error("Applicant already has an active match");
    }
  } else await assertParticipantsAvailable(ctx, maleId, femaleId, matchId);
  const now = Date.now();
  if (!matchId) matchId = await ctx.db.insert("matches", { maleRegistrationId: maleId, femaleRegistrationId: femaleId, interestId: interest._id, interestType: "mutual_interest", status: "reviewing", contactGate: "pending_admin_approval", initiatedBy: "interest_signal", createdAt: now, updatedAt: now });
  const match = (await ctx.db.get(matchId))!;
  // A joined connection is already reconciled. Retried finals must not rewrite
  // its timestamps, history, or pending-review queue.
  if (rows.every(({ interest: row, flow }) =>
    row.matchId === matchId && row.status === "converted_to_match" && row.adminStatus === "matched" &&
    flow.requesterFinalApprovalAt === decisions.get(row.fromRegistrationId) &&
    flow.recipientFinalApprovalAt === decisions.get(row.toRegistrationId) &&
    (!row.femaleWorkflow || row.femaleWorkflow.sisterConfirmedAt === decisions.get(femaleId))
  ) && (match.contactGate === "pending_admin_approval" || match.contactGate === "contacts_released")) return matchId;
  const releasedAt = match.adminReleasedAt ?? rows.find(r => r.flow.contactSharedAt !== undefined)?.flow.contactSharedAt;
  const released = match.contactGate === "contacts_released" || (!match.contactGate && releasedAt !== undefined);
  for (const { interest: row, flow } of rows) {
    await preserveFinalApprovalHistory(ctx, row, flow, {requesterFinalApprovalAt: decisions.get(row.fromRegistrationId), recipientFinalApprovalAt: decisions.get(row.toRegistrationId), ...(row.femaleWorkflow ? {sisterConfirmedAt: decisions.get(femaleId)} : {})}, "bilateral_join");
    await ctx.db.patch(row._id, { matchId, status: "converted_to_match", adminStatus: "matched", ...(row.femaleWorkflow ? { femaleWorkflow: { ...row.femaleWorkflow, state: row.femaleWorkflow.state === "private_documented" || !row.femaleWorkflow.reviewTokenHash ? "private_documented" as const : released ? "contacts_released" as const : "pending_admin_approval" as const, brotherAcceptedAt: row.femaleWorkflow.brotherAcceptedAt, sisterConfirmedAt: decisions.get(femaleId), ...(released ? { adminReleasedAt: releasedAt } : {}) } } : {}), updatedAt: now });
    await ctx.db.patch(flow._id, { requesterFinalApproval: "approved", recipientFinalApproval: "approved", requesterFinalApprovalAt: decisions.get(row.fromRegistrationId), recipientFinalApprovalAt: decisions.get(row.toRegistrationId), flowStatus: released ? "contact_shared" : "awaiting_final_approvals", bioVisibleAt: flow.bioVisibleAt ?? now, ...(released ? { contactSharedAt: flow.contactSharedAt ?? releasedAt } : {}), updatedAt: now });
  }
  if (!released) await queuePendingReview(ctx, matchId);
  return matchId;
}

export function contactsWereReleased(match: Doc<"matches"> | null, flows: readonly Doc<"interestFlows">[]) {
  return match?.adminReleasedAt !== undefined || match?.status === "contact_shared" || match?.contactSharedNotificationSentAt !== undefined || match?.contactGate === "contacts_released" || (!match?.contactGate && flows.some(flow => flow.contactSharedAt !== undefined));
}

export async function releasePairContacts(ctx: MutationCtx, match: Doc<"matches">) {
  if (match.closedReason === "participant_archived" || match.testResetAt !== undefined || ["closed", "declined", "paused"].includes(match.status)) throw new Error("Match is not active");
  if (!match.interestId && match.matchmakerPresentedAt !== undefined) {
    if (match.matchmakerWithdrawnAt !== undefined || match.maleMatchmakerApprovalAt === undefined || match.femaleMatchmakerApprovalAt === undefined) throw new Error("Both applicants must give final approval before contacts can be shared");
    const alreadyReleased = contactsWereReleased(match, []);
    if (!alreadyReleased) {
      for (const id of [match.maleRegistrationId, match.femaleRegistrationId]) if (!await hasCurrentMatchConsent(ctx, match, id)) throw new Error("Both applicants must give final approval before contacts can be shared");
    }
    const {male, female} = await assertParticipantsAvailable(ctx, match.maleRegistrationId, match.femaleRegistrationId, match._id);
    if ([male, female].some(p => !p.email || !p.phone)) throw new Error("Both applicants must have contact details");
    const now = Date.now();
    await ctx.db.patch(match._id, {status: "contact_shared", contactGate: "contacts_released", adminReleasedAt: match.adminReleasedAt ?? now, updatedAt: now});
    if (!alreadyReleased) await enqueueReleasedContacts(ctx, match._id);
    for (const p of [male, female]) await ctx.db.patch(p._id, {activeMatchId: match._id});
    return;
  }
  const interest = match.interestId ? await ctx.db.get(match.interestId) : null;
  if (!interest) throw new Error("Active linked interest required");
  assertMatchInterest(match, interest);
  const flows = await linkedFlows(ctx, interest);
  if (flows.some(f => f.requesterFinalApproval !== "approved" || f.recipientFinalApproval !== "approved")) throw new Error("Both applicants must give final approval before contacts can be shared");
  const { male, female } = await assertParticipantsAvailable(ctx, match.maleRegistrationId, match.femaleRegistrationId, match._id);
  if ([male, female].some(p => !p.email || !p.phone)) throw new Error("Both applicants must have contact details");
  const alreadyReleased = contactsWereReleased(match, flows);
  const now = Date.now();
  if (!alreadyReleased) {
    const decisions = await pairDecisions(ctx, await pairFlows(ctx, interest));
    if (![match.maleRegistrationId, match.femaleRegistrationId].every(id => decisions.has(id))) throw new Error("Both applicants must give fresh final approval before contacts can be shared");
    await ctx.db.patch(match._id, { contactGate: "contacts_released", adminReleasedAt: now });
    for (const flow of flows) {
      await ctx.db.patch(flow._id, { flowStatus: "contact_shared", contactSharedAt: now, updatedAt: now });
      const row = (await ctx.db.get(flow.interestId))!;
      if (row.femaleWorkflow) await ctx.db.patch(row._id, { femaleWorkflow: { ...row.femaleWorkflow, state: row.femaleWorkflow.state === "private_documented" || !row.femaleWorkflow.reviewTokenHash ? "private_documented" : "contacts_released", adminReleasedAt: now }, updatedAt: now });
      await ctx.db.insert("interestFlowEvents", { interestFlowId: flow._id, interestId: flow.interestId, actor: "system", eventType: "contacts_disclosed_in_portal", createdAt: now });
    }
    for (const person of [male, female]) await enqueueContactDelivery(ctx, interest._id, person._id, "contacts_ready");
    await enqueueReleasedContacts(ctx, match._id);
  }
  await ctx.db.patch(match._id, { status: "contact_shared", updatedAt: now });
  for (const person of [male, female]) await ctx.db.patch(person._id, { activeMatchId: match._id });
}

export async function setPairPaused(ctx: MutationCtx, match: Doc<"matches">, paused: boolean, actorId?: Id<"registrations">) {
  if (isManualMatchDraft(match)) throw new Error("Private drafts can only be edited or closed; presentation is not available yet");
  if (match.closedReason === "participant_archived" || match.testResetAt !== undefined || ["closed", "declined"].includes(match.status)) throw new Error("Match is not active");
  if (actorId && ![match.maleRegistrationId, match.femaleRegistrationId].includes(actorId)) throw new Error("Unauthorized");
  const primary = match.interestId ? await ctx.db.get(match.interestId) : null;
  const flows = primary ? await linkedFlows(ctx, primary) : [];
  if (match.interestId && !primary) throw new Error("Linked interest missing");
  if (primary) {
    assertMatchInterest(match, primary);
    if (actorId && !paused) await requireRelationshipEventAccess(ctx, primary);
  }
  const male = await ctx.db.get(match.maleRegistrationId);
  const female = await ctx.db.get(match.femaleRegistrationId);
  if (!male || !female || male.gender !== "male" || female.gender !== "female" || male._id === female._id) throw new Error("Linked pair mismatch");
  if (!paused) await assertParticipantsAvailable(ctx, male._id, female._id, match._id);
  if ((match.status === "paused") === paused) return match._id;
  const released = contactsWereReleased(match, flows);
  const status = paused ? "paused" : released ? "contact_shared" : "reviewing";
  await ctx.db.patch(match._id, { status, ...(released && !match.interestId ? { contactGate: "contacts_released" as const } : {}), updatedAt: Date.now() });
  for (const person of [male, female]) {
    if (paused && person.activeMatchId === match._id) await ctx.db.patch(person._id, { activeMatchId: undefined });
    if (!paused && released) await ctx.db.patch(person._id, { activeMatchId: match._id });
  }
  for (const flow of flows) await ctx.db.insert("interestFlowEvents", { interestFlowId: flow._id, interestId: flow.interestId, actor: actorId ? "applicant" : "system", ...(actorId ? { actorRegistrationId: actorId } : {}), eventType: paused ? "match_paused" : "match_resumed", createdAt: Date.now() });
  return match._id;
}
