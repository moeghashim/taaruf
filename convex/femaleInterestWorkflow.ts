import { connectionPhotoUrl } from "../src/lib/connection-photo";
import { hasConnectionFinalConsent, commitmentProjection, assertConnectionAvailable } from "./finalCommitment";
import { requireRelationshipEventAccess } from "./eventRelationshipAccess";
import { decisionNoteArgs, saveDecisionNote, decisionAlreadyRecorded } from "./privateDecisionNotes";
import { assertCanonicalAction, sharedMutual, pendingReciprocal, linkPendingReciprocal, aliases } from "./reciprocalConnection";
import { ownClosedDecision } from "./ownClosedConnection";
import { enqueueFinalRequests, currentFinalRequest } from "./finalRequest";
import { assertNotArchived } from "./archiveRules";
import { interestBioVisible } from "./bioVisibility";
import { currentSisterConfirmation } from "./sisterConfirmationActivation";
import { currentAge } from "./birthdays";
import { deliveryAuthorized } from "./brotherReviewActivation";
import { sessionAllowed } from "./capabilitySecurity";
import { applicantConnectionNotice, applicantApprovalNote, type ApplicantApprovalNote, contactsVisible, enqueueContactDelivery, deliveryParticipants, linkedFlows, recordPairApproval, releasePairContacts } from "./contactGate";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./adminAuthorization";
import { demoteOpenInterestsInvolvingRegistration, createInitialInterestFlow } from "./interestRules";

type ReadCtx = QueryCtx | MutationCtx;
const interestArgs = { interestId: v.id("interests") };
const applicantArgs = { ...interestArgs, sessionHash: v.string() };
const reviewArgs = { ...applicantArgs, reviewTokenHash: v.optional(v.string()) };
const adminArgs = { ...interestArgs, adminSecret: v.optional(v.string()) };
export async function actor(ctx: ReadCtx, sessionHash: string) {
  const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", sessionHash)).unique();
  if (!session || !(await sessionAllowed(ctx, session))) throw new Error("Unauthorized");
  const person = await ctx.db.get(session.registrationId);
  if (!person || person.status !== "approved") throw new Error("Unauthorized");
  assertNotArchived(person);
  return person;
}
export async function active(ctx: ReadCtx, id: Id<"interests">, allowPaused = false, administrative = false) {
  const interest = await ctx.db.get(id);
  if (!interest?.femaleWorkflow || interest.testReset || ["closed", "declined", "withdrawn"].includes(interest.status) || ["declined", "revoked"].includes(interest.femaleWorkflow.state)) throw new Error("Female review unavailable");
  if (!administrative) await requireRelationshipEventAccess(ctx, interest);
  await assertCanonicalAction(ctx, interest);
  await assertConnectionAvailable(ctx, interest);
  const sister = await ctx.db.get(interest.fromRegistrationId);
  const brother = await ctx.db.get(interest.toRegistrationId);
  if (!sister || !brother || sister.gender !== "female" || brother.gender !== "male" || sister.status !== "approved" || brother.status !== "approved") throw new Error("Applicants unavailable");
  assertNotArchived(sister);
  assertNotArchived(brother);
  if ([sister, brother].some(p => p.lastRestoredArchivedAt !== undefined && interest.createdAt <= p.lastRestoredArchivedAt)) throw new Error("Female review unavailable");
  const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", id)).unique();
  if (!flow) throw new Error("Female review unavailable");
  if (flow && (["closed", "declined"].includes(flow.flowStatus) || flow.fromRegistrationId !== sister._id || flow.toRegistrationId !== brother._id)) throw new Error("Female review unavailable");
  const match = interest.matchId ? await ctx.db.get(interest.matchId) : null;
  if (interest.matchId && (!match || match.testResetAt !== undefined || (["closed", "declined"].includes(match.status) || (!allowPaused && match.status === "paused")) || match.maleRegistrationId !== brother._id || match.femaleRegistrationId !== sister._id)) throw new Error("Match unavailable");
  if (match) await linkedFlows(ctx, interest);
  return { interest, workflow: interest.femaleWorkflow, sister, brother, flow, match };
}
/** Exact inbound first-name grant approved in name4436/Omar4449. */
export async function acceptedInboundFirstName(ctx: ReadCtx, interest: Doc<"interests">, viewerId: Id<"registrations">): Promise<string | null> {
  if (viewerId !== interest.toRegistrationId || !interest.femaleWorkflow) return null;
  try {
    const { workflow, sister } = await active(ctx, interest._id, true);
    checkReview(workflow);
    if (!await interestBioVisible(ctx, interest)) return null;
    return sister.name.trim().split(/\s+/u)[0] || null;
  } catch { return null; }
}
function checkReview(workflow: NonNullable<Doc<"interests">["femaleWorkflow"]>, hash?: string) {
  if (!workflow.reviewTokenHash || !workflow.reviewExpiresAt || workflow.reviewExpiresAt <= Date.now() || (hash !== undefined && hash !== workflow.reviewTokenHash)) throw new Error("Review link expired or invalid");
}
export function checkReviewToken(interest: Doc<"interests">, hash: string) {
  const workflow = interest.femaleWorkflow;
  if (!workflow || (interest.finalReopenedAt !== undefined && (workflow.reviewTokenIssuedAt === undefined || workflow.reviewTokenIssuedAt <= interest.finalReopenedAt))) throw new Error("Review link expired or invalid");
  checkReview(workflow, hash);
}
async function enqueue(ctx: MutationCtx, interest: Doc<"interests">, recipientId: Id<"registrations">, kind: Doc<"femaleWorkflowDeliveries">["kind"]) {
  await enqueueContactDelivery(ctx, interest._id, recipientId, kind);
}
export const createReview = mutation({ args: { ...adminArgs, reviewTokenHash: v.string() }, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  if (!/^[a-f0-9]{64}$/.test(args.reviewTokenHash)) throw new Error("SHA256 review token required");
  const existing = await ctx.db.get(args.interestId);
  if (existing && !existing.femaleWorkflow) {
    const sender = await ctx.db.get(existing.fromRegistrationId);
    const recipient = await ctx.db.get(existing.toRegistrationId);
    if (existing.testReset || existing.matchId || existing.visibility !== "internal_only" || !["new", "queued", "active", "deferred"].includes(existing.status) || sender?.gender !== "female" || recipient?.gender !== "male") throw new Error("Female review unavailable");
    // Explicit admin initiation only: never infer either participant's decision or photo consent.
    await ctx.db.patch(existing._id, { femaleWorkflow: { state: "private_documented" } });
  }
  if (existing) await createInitialInterestFlow(ctx, existing);
  const { interest, workflow, flow, match, brother, sister } = await active(ctx, args.interestId);
  const reopenedAccepted = interest.finalReopenedAt !== undefined && !match && workflow.state === "awaiting_sister_confirmation" && await interestBioVisible(ctx, interest);
  const needsMatchedConsent = !!match && ["pending_admin_approval", "contacts_released"].includes(workflow.state) && !await contactsVisible(ctx, interest, flow) && await interestBioVisible(ctx, interest) && (!await hasConnectionFinalConsent(ctx, interest, flow, brother._id) || !await hasConnectionFinalConsent(ctx, interest, flow, sister._id));
  if (!["private_documented", "awaiting_brother_review"].includes(workflow.state) && !reopenedAccepted && !needsMatchedConsent) throw new Error("Review already decided");
  if (match && interest.finalReopenedAt === undefined && (!flow || flow.requesterFinalApproval !== "approved" || flow.recipientFinalApproval !== "approved")) throw new Error("Explicit bilateral consent required");
  // Explicit sharing is the atomic canonicalization boundary. Withdrawal races
  // invalidate these reads; a surviving independent expression stays independent.
  if (workflow.state === "private_documented") {
    const pending = await pendingReciprocal(ctx, sister, brother, interest.eventId);
    if (pending?.own?._id === interest._id && pending.reverse) await linkPendingReciprocal(ctx, interest, pending.reverse);
  }
  if (interest.finalReopenedAt !== undefined && args.reviewTokenHash === workflow.reviewTokenHash) throw new Error("Use a fresh review token");
  const issuedAt = Math.max(Date.now(), (interest.finalReopenedAt ?? 0) + 1);
  const releasedAt = match?.adminReleasedAt ?? flow?.contactSharedAt;
  const released = match?.contactGate === "contacts_released" || (!!match && !match.contactGate && flow?.contactSharedAt !== undefined);
  const state = reopenedAccepted ? "awaiting_sister_confirmation" as const : match ? released ? "contacts_released" as const : "pending_admin_approval" as const : "awaiting_brother_review" as const;
  await ctx.db.patch(interest._id, { femaleWorkflow: { ...workflow, state, ...(released ? { adminReleasedAt: releasedAt } : {}), reviewTokenHash: args.reviewTokenHash, reviewTokenIssuedAt: issuedAt, reviewExpiresAt: Date.now() + 7 * 86400000 }, updatedAt: Date.now() });
  // One durable invitation per interest/recipient, including token reissues.
  // Only an explicit admin share can enqueue, never dashboard reads.
  if (state === "awaiting_brother_review") await enqueue(ctx, interest, brother._id, "brother_review");
  return { interestId: interest._id, state };
}});
function dashboardRows(ctx: ReadCtx, person: Doc<"registrations">) {
  return person.gender === "male"
    ? ctx.db.query("interests").withIndex("by_toRegistrationId_and_testReset", q => q.eq("toRegistrationId", person._id).eq("testReset", undefined))
    : ctx.db.query("interests").withIndex("by_fromRegistrationId_and_testReset", q => q.eq("fromRegistrationId", person._id).eq("testReset", undefined));
}
// Applicant projection: workflow stages and counterpart decisions remain server-only.
async function applicantReview(ctx: ReadCtx, row: Doc<"interests">, role: "brother" | "sister", flow: Doc<"interestFlows"> | null, paused = false, closed = false, released = false) {
  const workflow = row.femaleWorkflow!;
  const approval = role === "brother" ? flow?.recipientFinalApproval : flow?.requesterFinalApproval;
  const ownDecision = approval === "declined" ? "declined" : released ? approval ?? "pending" : await hasConnectionFinalConsent(ctx, row, flow, role === "brother" ? row.toRegistrationId : row.fromRegistrationId) ? "approved" : "pending";
  const initial = role === "brother" && workflow.state === "awaiting_brother_review";
  const final = !released && ["awaiting_sister_confirmation", "pending_admin_approval", "contacts_released"].includes(workflow.state) && flow?.recipientDecision === "accepted" && !!workflow.brotherAcceptedAt && ownDecision === "pending";
  const ownReview = initial || final;
  const expired = role === "brother" && ownReview && (!workflow.reviewExpiresAt || workflow.reviewExpiresAt <= Date.now());
  return { approvalNote: null as ApplicantApprovalNote, interestId: row._id, role, paused: released && paused, ownDecision,
    state: closed ? "closed" as const : released ? "contacts_released" as const : "in_review" as const,
    ownAction: !closed && !paused && ownReview && !expired ? "review" as const : null,
    ownActionStage: !closed && !paused && ownReview && !expired ? initial ? "initial" as const : "final" as const : null,
    reviewExpired: !closed && expired,
    // Match creation is private until contact release.
    canPause: !closed && released && !!row.matchId,
    canView: !closed && workflow.state !== "private_documented" && !!workflow.reviewTokenHash,
  };
}
async function visibleReviews(ctx: ReadCtx, person: Doc<"registrations">, rows: Doc<"interests">[]) {
  const result = [];
  for (const row of rows) {
    if (!row.femaleWorkflow || (person.gender === "male" && (row.femaleWorkflow.state === "private_documented" || !row.femaleWorkflow.reviewTokenHash))) continue;
    const role = person.gender === "male" ? "brother" as const : "sister" as const;
    const commitmentState = await commitmentProjection(ctx, row, person._id);
    if (commitmentState.holdStatus) { result.push({ ...await applicantReview(ctx, row, role, null), ...commitmentState, ownAction: null, ownActionStage: null, canView: false, canPause: false, approvalNote: null }); continue; }
    try { const { flow, match } = await active(ctx, row._id, true); result.push({ ...commitmentState, ...await applicantReview(ctx, row, role, flow, match?.status === "paused", false, await contactsVisible(ctx, row, flow)), connectionNotice: await applicantConnectionNotice(ctx, row, person._id), approvalNote: await applicantApprovalNote(ctx, row, person._id), ...(await sharedMutual(ctx, row) ? { mutualInterest: true } : {}) }); }
    catch {
      // Retain only neutral history, never restore profile/contact access on closure.
      if (row.testReset) continue;
      const match = row.matchId ? await ctx.db.get(row.matchId) : null;
      if (match?.testResetAt !== undefined) continue;
      const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", row._id)).unique();
      if (flow && (flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId)) continue;
      const ownDecision = await ownClosedDecision(ctx, row, flow, person._id);
      if (ownDecision) result.push({ ...await applicantReview(ctx, row, role, flow, false, true), ownDecision });
    }
  }
  return result;
}
// Compatibility preview; website uses the cursor endpoint below.
export const getDashboard = query({ args: { sessionHash: v.string() }, handler: async (ctx, args) => {
  const person = await actor(ctx, args.sessionHash);
  return await visibleReviews(ctx, person, await dashboardRows(ctx, person).order("desc").take(100));
}});
export const getDashboardPage = query({ args: { sessionHash: v.string(), paginationOpts: paginationOptsValidator }, handler: async (ctx, args) => {
  const person = await actor(ctx, args.sessionHash);
  const page = await dashboardRows(ctx, person).order("desc").paginate({ ...args.paginationOpts, numItems: Math.min(100, Math.max(1, args.paginationOpts.numItems)) });
  // Filter after pagination: an empty visible page must retain its continuation.
  return { ...page, page: await visibleReviews(ctx, person, page.page) };
}});
export const getReviewAccess = query({ args: reviewArgs, handler: async (ctx, args) => {
  const person = await actor(ctx, args.sessionHash);
  const data = await active(ctx, args.interestId, true);
  if (![data.brother._id, data.sister._id].includes(person._id)) throw new Error("Unauthorized");
  if (data.workflow.state === "private_documented" || !data.workflow.reviewTokenHash) throw new Error("Review unavailable");
  if (args.reviewTokenHash !== undefined) checkReviewToken(data.interest, args.reviewTokenHash);
  if (person._id === data.brother._id && (data.workflow.state === "awaiting_brother_review" || args.reviewTokenHash !== undefined)) checkReview(data.workflow, args.reviewTokenHash);
  const profile = person._id === data.brother._id ? data.sister : data.brother;
  const linked = await aliases(ctx, data.interest);
  const brotherGrant = linked.length === 1 ? linked[0] : null;
  const photos = person._id === data.brother._id
    ? data.interest.senderPhotoConsent === "yes" && data.interest.senderPhotoConsentRevokedAt === undefined
    : brotherGrant
      ? brotherGrant.senderPhotoConsent === "yes" && brotherGrant.senderPhotoConsentRevokedAt === undefined
      : profile.photoSharingPermission === "yes" ||
        (data.flow.photoDecision === "approved" && data.flow.photoRequestedByRegistrationId === person._id);
  const imageUrls = photos ? (profile.imageStorageIds ?? []).map(id => connectionPhotoUrl({ interestId: data.interest._id }, id, args.reviewTokenHash)) : [];
  const released = await contactsVisible(ctx, data.interest, data.flow);
  const firstName = await acceptedInboundFirstName(ctx, data.interest, person._id);
  return { ...await commitmentProjection(ctx, data.interest, person._id), ...await applicantReview(ctx, data.interest, person._id === data.brother._id ? "brother" : "sister", data.flow, data.match?.status === "paused", false, released),
    connectionNotice: await applicantConnectionNotice(ctx, data.interest, person._id), approvalNote: await applicantApprovalNote(ctx, data.interest, person._id),
    ...(await sharedMutual(ctx, data.interest) ? { mutualInterest: true } : {}),
    profile: { requirementsVisible: person._id === data.brother._id || Boolean(data.workflow.brotherAcceptedAt), ...(person._id === data.brother._id ? (firstName ? { name: firstName } : {}) : { name: profile.name }), label: person._id === data.brother._id ? firstName ?? `Applicant #${profile.publicApplicantNumber ?? "—"}` : profile.name, applicantNumber: profile.publicApplicantNumber ?? null, age: await currentAge(ctx, profile), maritalStatus: profile.maritalStatus, education: profile.education, job: profile.job, ethnicity: profile.ethnicity ?? null, shareableBio: await interestBioVisible(ctx, data.interest) ? profile.shareableBio ?? null : null, prayerCommitment: profile.prayerCommitment ?? null, hijabResponse: profile.hijabResponse ?? null, spouseRequirement1: person._id === data.brother._id || data.workflow.brotherAcceptedAt ? profile.spouseRequirement1 ?? null : null, spouseRequirement2: person._id === data.brother._id || data.workflow.brotherAcceptedAt ? profile.spouseRequirement2 ?? null : null, spouseRequirement3: person._id === data.brother._id || data.workflow.brotherAcceptedAt ? profile.spouseRequirement3 ?? null : null, imageUrls, email: released ? profile.email : null, phone: released ? profile.phone : null } };
}});
export const respond = mutation({ args: { ...decisionNoteArgs, ...reviewArgs, decision: v.union(v.literal("accept"), v.literal("decline")) }, handler: async (ctx, args) => {
  const person = await actor(ctx, args.sessionHash);
  if (args.decision === "decline" && await decisionAlreadyRecorded(ctx, args, person._id, "decline", {interestId: args.interestId})) return {ownDecision: "declined" as const};
  const { interest, workflow, brother, sister, flow } = await active(ctx, args.interestId);
  if (person._id !== brother._id) throw new Error("Unauthorized");
  if (!workflow.reviewTokenHash) throw new Error("Review unavailable");
  if (args.reviewTokenHash !== undefined) checkReviewToken(interest, args.reviewTokenHash);
  if (["pending_admin_approval", "contacts_released"].includes(workflow.state) && args.decision === "accept") return { ownDecision: await contactsVisible(ctx, interest, flow) || await hasConnectionFinalConsent(ctx, interest, flow, person._id) ? "approved" as const : "pending" as const };
  checkReview(workflow, args.reviewTokenHash);
  if (workflow.state === "awaiting_sister_confirmation" && args.decision === "accept") return { ownDecision: await hasConnectionFinalConsent(ctx, interest, flow, person._id) ? "approved" as const : "pending" as const };
  if (workflow.state !== "awaiting_brother_review") throw new Error("Review already decided");
  const state = args.decision === "accept" ? "awaiting_sister_confirmation" as const : "declined" as const;
  if (args.decision === "decline") await saveDecisionNote(ctx, args, person._id, "decline", "initial", { interest });
  if (args.decision === "decline") await recordPairApproval(ctx, interest, person._id, false);
  await ctx.db.patch(interest._id, { femaleWorkflow: { ...workflow, state, brotherAcceptedAt: args.decision === "accept" ? Date.now() : undefined }, ...(args.decision === "decline" ? { status: "declined" as const, adminStatus: "declined" as const } : {}), updatedAt: Date.now() });
  if (args.decision === "accept") {
    const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", interest._id)).unique();
    if (flow) await ctx.db.patch(flow._id, { recipientDecision: "accepted", bioVisibleAt: flow.bioVisibleAt ?? Date.now(), flowStatus: "bio_review", updatedAt: Date.now() });
  }
  if (args.decision === "accept") {
    await enqueueFinalRequests(ctx, interest._id);
    await enqueue(ctx, interest, sister._id, "sister_confirmation");
  }
  return { ownDecision: args.decision === "accept" ? "pending" as const : "declined" as const };
}});
export const brotherFinal = mutation({ args: { ...decisionNoteArgs, ...reviewArgs, approved: v.boolean(), confirmationAcknowledged: v.optional(v.boolean()) }, handler: async (ctx, args) => {
  const person = await actor(ctx, args.sessionHash);
  if (!args.approved && await decisionAlreadyRecorded(ctx, args, person._id, "decline", {interestId: args.interestId})) return {ownDecision: "declined" as const};
  const { interest, workflow, brother, flow } = await active(ctx, args.interestId);
  if (person._id !== brother._id) throw new Error("Unauthorized");
  if (args.reviewTokenHash !== undefined) checkReviewToken(interest, args.reviewTokenHash);
  if (await contactsVisible(ctx, interest, flow)) {
    if (args.approved) return {ownDecision: "approved" as const};
    throw new Error("Close or pause the official connection instead");
  }
  checkReview(workflow, args.reviewTokenHash);
  if (!["awaiting_sister_confirmation", "pending_admin_approval", "contacts_released"].includes(workflow.state) || !await interestBioVisible(ctx, interest)) throw new Error("Initial acceptance required before final review");
  if (!args.approved) await saveDecisionNote(ctx, args, person._id, "decline", "final", { interest });
  await recordPairApproval(ctx, interest, person._id, args.approved, args.confirmationAcknowledged);
  return { ownDecision: args.approved ? "approved" as const : "declined" as const };
}});
export const confirm = mutation({ args: { ...decisionNoteArgs, ...applicantArgs, confirmed: v.boolean(), confirmationAcknowledged: v.optional(v.boolean()) }, handler: async (ctx, args) => {
  const person = await actor(ctx, args.sessionHash);
  if (!args.confirmed && await decisionAlreadyRecorded(ctx, args, person._id, "decline", {interestId: args.interestId})) return {ownDecision: "declined" as const};
  const { interest, workflow, flow } = await active(ctx, args.interestId);
  if (person._id !== interest.fromRegistrationId) throw new Error("Unauthorized");
  if (!workflow.reviewTokenHash) throw new Error("Review unavailable");
  if (await contactsVisible(ctx, interest, flow) && args.confirmed) return { ownDecision: "approved" as const };
  if (!["awaiting_sister_confirmation", "pending_admin_approval", "contacts_released"].includes(workflow.state) || !await interestBioVisible(ctx, interest)) throw new Error("Review unavailable");
  if (!args.confirmed) { await saveDecisionNote(ctx, args, person._id, "decline", "final", { interest }); await recordPairApproval(ctx, interest, person._id, false); await ctx.db.patch(interest._id, { femaleWorkflow: { ...workflow, state: "declined" }, status: "declined", adminStatus: "declined", updatedAt: Date.now() }); return { ownDecision: "declined" as const }; }
  if (!await hasConnectionFinalConsent(ctx, interest, flow, person._id)) await ctx.db.patch(interest._id, { femaleWorkflow: { ...workflow, sisterConfirmedAt: workflow.sisterConfirmedAt ?? Date.now() } });
  await recordPairApproval(ctx, (await ctx.db.get(interest._id))!, person._id, true, args.confirmationAcknowledged);
  return { ownDecision: "approved" as const };
}});
export const releaseContacts = mutation({ args: adminArgs, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  const { interest, match } = await active(ctx, args.interestId);
  if (!match) throw new Error("Valid match required");
  await releasePairContacts(ctx, match);
  for (const id of [match.maleRegistrationId, match.femaleRegistrationId]) await demoteOpenInterestsInvolvingRegistration(ctx, id, match._id);
  return { state: "contacts_released" as const, matchId: interest.matchId! };
}});
export const revokeReview = mutation({ args: adminArgs, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret); const { interest, workflow } = await active(ctx, args.interestId, false, true);
  if (interest.matchId) throw new Error("Close official match instead");
  await ctx.db.patch(interest._id, { femaleWorkflow: { ...workflow, state: "revoked", reviewTokenHash: undefined }, status: "closed", updatedAt: Date.now() }); return null;
}});
export const listDeliveries = query({ args: { adminSecret: v.optional(v.string()), interestId: v.optional(v.id("interests")) }, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  if (args.interestId) return await ctx.db.query("femaleWorkflowDeliveries").withIndex("by_interestId", q => q.eq("interestId", args.interestId!)).take(100);
  // Failures have their own bounded queue: newer successful history cannot hide them.
  const failures = await ctx.db.query("femaleWorkflowDeliveries").withIndex("by_status_and_nextAttemptAt", q => q.eq("status", "failed")).take(100);
  const recent = await ctx.db.query("femaleWorkflowDeliveries").order("desc").take(100);
  return [...failures, ...recent.filter(row => !failures.some(f => f._id === row._id))];
}});
export const listDeliveriesPage = query({ args: { adminSecret: v.optional(v.string()), interestId: v.optional(v.id("interests")), view: v.union(v.literal("failed"), v.literal("history")), paginationOpts: paginationOptsValidator }, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  const rows = args.interestId
    ? args.view === "failed"
      ? ctx.db.query("femaleWorkflowDeliveries").withIndex("by_interestId_and_status", q => q.eq("interestId", args.interestId!).eq("status", "failed"))
      : ctx.db.query("femaleWorkflowDeliveries").withIndex("by_interestId", q => q.eq("interestId", args.interestId!))
    : args.view === "failed"
      ? ctx.db.query("femaleWorkflowDeliveries").withIndex("by_status_and_nextAttemptAt", q => q.eq("status", "failed"))
      : ctx.db.query("femaleWorkflowDeliveries");
  return await rows.order(args.view === "failed" ? "asc" : "desc").paginate({ ...args.paginationOpts, numItems: Math.min(100, Math.max(1, args.paginationOpts.numItems)) });
}});
export const retryDelivery = mutation({ args: { adminSecret: v.optional(v.string()), deliveryId: v.id("femaleWorkflowDeliveries") }, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret); const row = await ctx.db.get(args.deliveryId);
  if (!row || row.resetAuditId !== undefined || row.status !== "failed") throw new Error("Only failed delivery can retry");
  if (!await deliveryAuthorized(ctx, row)) throw new Error("Delivery unavailable: not authorized by activation boundary/kind");
  const interest = await ctx.db.get(row.interestId);
  if (row.kind === "final_request") await currentFinalRequest(ctx, row);
  else if (interest?.femaleWorkflow) {
    const { workflow, brother, sister } = await active(ctx, row.interestId, true);
    if (row.kind === "sister_confirmation" && (!currentSisterConfirmation(interest, row) || (row.sisterRecipientEmail !== undefined && row.sisterRecipientEmail !== sister.email))) throw new Error("Sister confirmation unavailable for retry");
    if (row.kind === "brother_review" && (row.recipientId !== brother._id || workflow.state !== "awaiting_brother_review" || !workflow.reviewTokenHash || !workflow.reviewExpiresAt || workflow.reviewExpiresAt <= Date.now())) throw new Error("Review unavailable for retry");
  } else await deliveryParticipants(ctx, row.interestId);
  if (row.firstAttemptAt !== undefined && Date.now() - row.firstAttemptAt >= 23 * 3600000) throw new Error("Idempotency window expired; reconcile provider delivery manually");
  await ctx.db.patch(row._id, { status: "pending", nextAttemptAt: Date.now(), error: undefined }); return null;
}});
