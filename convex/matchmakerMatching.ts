import { connectionPhotoUrl } from "../src/lib/connection-photo";
import { hasCurrentMatchConsent, reserve, commitment, matchHoldStatus } from "./finalCommitment";
import { decisionNoteArgs, saveDecisionNote, decisionAlreadyRecorded } from "./privateDecisionNotes";
import { reconcileForPerson } from "./suggestionOptin";
import { clearMatchParticipantPointers } from "./matchAvailability";
import { isSecurityRetired } from "./registrationSecurity";
import { currentAge } from "./birthdays";
import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { assertNotArchived } from "./archiveRules";
import { sessionAllowed } from "./capabilitySecurity";
import { requireAdmin } from "./adminAuthorization";
import { assertParticipantsAvailable, releasePairContacts, type ApplicantApprovalNote, type ConnectionNotice } from "./contactGate";

type ReadCtx = QueryCtx | MutationCtx;
const activationKey = "matchmakerEmailActivationAt";
async function emailActivation(ctx: ReadCtx) {
  const row = await ctx.db.query("settings").withIndex("by_key", q => q.eq("key", activationKey)).unique();
  const at = Number(row?.value);
  return Number.isSafeInteger(at) && at > 0 ? at : null;
}
// Immutable operator-only cutoff; deployment alone never enables email.
export const prepareEmailActivation = internalMutation({args: {}, handler: async ctx => {
  const existing = await emailActivation(ctx);
  if (existing !== null) return {activationAt: existing};
  const activationAt = Date.now();
  await ctx.db.insert("settings", {key: activationKey, value: String(activationAt)});
  return {activationAt};
}});
export const emailReadiness = query({args: {adminSecret: v.optional(v.string())}, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  return {activationAt: await emailActivation(ctx)};
}});
function manual(m: Doc<"matches">) { return !m.interestId && (m.interestType === "admin_suggested" || m.initiatedBy === "admin_recommendation"); }
function released(m: Doc<"matches">) { return m.contactGate === "contacts_released" || m.adminReleasedAt !== undefined || m.status === "contact_shared" || m.contactSharedNotificationSentAt !== undefined; }
function publicFollowup(f: Doc<"matches">["maleFollowup"]) { return f ? {status: f.status, updatedAt: f.updatedAt} : undefined; }
function openConnection(m: Doc<"matches">) { return m.closedReason !== "participant_archived" && m.matchmakerWithdrawnAt === undefined && !["closed", "declined"].includes(m.status); }
function active(m: Doc<"matches">) { return openConnection(m) && m.status !== "paused"; }
async function person(ctx: ReadCtx, hash: string) {
  const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", hash)).unique();
  if (!session || !await sessionAllowed(ctx, session)) throw new Error("Unauthorized");
  const row = await ctx.db.get(session.registrationId);
  if (!row) throw new Error("Unauthorized");
  return row;
}
async function ownMatch(ctx: ReadCtx, hash: string, id: Id<"matches">) {
  const owner = await person(ctx, hash);
  const match = await ctx.db.get(id);
  if (!match || !manual(match) || match.testResetAt !== undefined || ![match.maleRegistrationId, match.femaleRegistrationId].includes(owner._id) || (match.matchmakerPresentedAt === undefined && !released(match))) throw new Error("Match unavailable");
  return {owner, match};
}
export const setConsent = mutation({
  args: {sessionHash: v.string(), optedIn: v.boolean()},
  handler: async (ctx, args) => {
    const owner = await person(ctx, args.sessionHash);
    // Withdrawal of future consideration is always possible, including archived profiles.
    if (args.optedIn) assertNotArchived(owner);
    await ctx.db.patch(owner._id, {backgroundMatchmakingOptIn: args.optedIn, backgroundMatchmakingConsentUpdatedAt: Date.now()});
    await reconcileForPerson(ctx, owner._id, !args.optedIn);
    return null;
  },
});
export const present = mutation({
  args: {adminSecret: v.optional(v.string()), matchId: v.id("matches"), emailReady: v.optional(v.boolean())},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    return presentMatch(ctx, args);
  },
});
export const getMine = query({
  args: {sessionHash: v.string()},
  handler: async (ctx, args) => {
    const owner = await person(ctx, args.sessionHash);
    const rows = owner.gender === "male"
      ? await ctx.db.query("matches").withIndex("by_maleRegistrationId", q => q.eq("maleRegistrationId", owner._id)).order("desc").take(1001)
      : await ctx.db.query("matches").withIndex("by_femaleRegistrationId", q => q.eq("femaleRegistrationId", owner._id)).order("desc").take(1001);
    if (rows.length > 1000) throw new Error("Match history requires support review");
    const matches = [];
    for (const m of rows) {
      if (!manual(m) || m.testResetAt !== undefined || (m.matchmakerPresentedAt === undefined && !released(m))) continue;
      const male = m.maleRegistrationId === owner._id;
      const p = await ctx.db.get(male ? m.femaleRegistrationId : m.maleRegistrationId);
      const held = await matchHoldStatus(ctx, m);
      const own = await commitment(ctx, owner._id);
      const accessible = !["closed", "declined"].includes(m.status) && m.matchmakerWithdrawnAt === undefined && !held && owner.archivedAt === undefined && !isSecurityRetired(owner) && p?.archivedAt === undefined && !isSecurityRetired(p) && m.closedReason !== "participant_archived" &&
        ![owner, p].some(person => person?.lastRestoredArchivedAt !== undefined && m.createdAt <= person.lastRestoredArchivedAt);
      const contactShared = released(m);
      let approvalNote: ApplicantApprovalNote = null;
      let connectionNotice: ConnectionNotice | null = m.matchmakerWithdrawnAt !== undefined || ["closed", "declined"].includes(m.status) ? "closed" : m.status === "paused" ? "paused" : contactShared ? "released" : !accessible || !p ? "unavailable" : null;
      if (accessible && active(m) && !contactShared && p && m.matchmakerPresentedAt !== undefined) {
        try {
          await assertParticipantsAvailable(ctx, m.maleRegistrationId, m.femaleRegistrationId, m._id);
          if (await hasCurrentMatchConsent(ctx, m, owner._id)) approvalNote = await hasCurrentMatchConsent(ctx, m, p._id) ? "both_approved" : male ? "awaiting_sister" : "awaiting_brother";
        } catch { connectionNotice = "unavailable"; /* Never changes consent. */ }
      }
      const images = accessible && (contactShared || active(m)) && p?.photoSharingPermission === "yes" ? (p.imageStorageIds ?? []).map(storageId => ({url: connectionPhotoUrl({ matchId: m._id }, storageId)})) : [];
      matches.push({holdStatus: held, canCloseCommitment: openConnection(m) && !contactShared && own?.matchId === m._id, connectionNotice, approvalNote, _id: m._id, status: m.status === "declined" ? "closed" : m.status, presentedAt: m.matchmakerPresentedAt, contactShared, canWithdraw: !["closed", "declined"].includes(m.status) && accessible && !contactShared && m.matchmakerWithdrawnAt === undefined && own?.matchId !== m._id, canApprove: !connectionNotice && accessible && !contactShared && active(m) && p !== null && owner.status === "approved", withdrawnAt: m.matchmakerWithdrawnBy === owner._id ? m.matchmakerWithdrawnAt : undefined,
        myApproval: contactShared ? (male ? m.maleMatchmakerApprovalAt : m.femaleMatchmakerApprovalAt) !== undefined : await hasCurrentMatchConsent(ctx, m, owner._id),
        myFollowup: publicFollowup(male ? m.maleFollowup : m.femaleFollowup),
        partner: accessible && p ? {publicApplicantNumber: p.publicApplicantNumber, age: await currentAge(ctx, p), gender: p.gender, maritalStatus: p.maritalStatus, education: p.education, job: p.job, ethnicity: p.ethnicity, prayerCommitment: p.prayerCommitment, hijabResponse: p.hijabResponse, spouseRequirement1: p.spouseRequirement1, spouseRequirement2: p.spouseRequirement2, spouseRequirement3: p.spouseRequirement3, shareableBio: p.shareableBio, images, ...(contactShared ? {name: p.name, email: p.email, phone: p.phone} : {})} : null});
    }
    return {matchingEmailSuppressed: owner.matchingEmailSuppressed === true, optedIn: owner.backgroundMatchmakingOptIn === true, consentUpdatedAt: owner.backgroundMatchmakingConsentUpdatedAt, matches};
  },
});
const applicantMatchArgs = {sessionHash: v.string(), matchId: v.id("matches")};
export const approve = mutation({args: {...applicantMatchArgs, confirmationAcknowledged: v.optional(v.boolean())}, handler: async (ctx, args) => {
  const {owner, match} = await ownMatch(ctx, args.sessionHash, args.matchId);
  assertNotArchived(owner);
  assertNotArchived(await ctx.db.get(owner._id === match.maleRegistrationId ? match.femaleRegistrationId : match.maleRegistrationId));
  if (!active(match) || owner.status !== "approved") throw new Error("Match unavailable");
  if (released(match)) return null;
  const field = owner._id === match.maleRegistrationId ? "maleMatchmakerApprovalAt" : "femaleMatchmakerApprovalAt";
  if (await matchHoldStatus(ctx, match)) throw new Error("Connection is on hold");
  if (!await hasCurrentMatchConsent(ctx, match, owner._id)) {
    const previousAt = match[field];
    const at = await reserve(ctx, owner._id, { match }, args.confirmationAcknowledged);
    await ctx.db.patch(match._id, {[field]: at, updatedAt: at,
      ...(previousAt !== undefined ? {matchmakerApprovalHistory: [...(match.matchmakerApprovalHistory ?? []), {actorRegistrationId: owner._id, previousApprovalAt: previousAt, confirmedAt: at}]} : {})});
  }
  return null;
}});
export const withdraw = mutation({args: {...applicantMatchArgs, ...decisionNoteArgs}, handler: async (ctx, args) => {
  const {owner, match} = await ownMatch(ctx, args.sessionHash, args.matchId);
  if (released(match)) throw new Error("Contacts have already been shared; this record is retained");
  if ((await commitment(ctx, owner._id))?.matchId === match._id) throw new Error("Use Close connection with a private reason");
  if (await decisionAlreadyRecorded(ctx, args, owner._id, "withdraw", {matchId: match._id})) return null;
  if (match.matchmakerWithdrawnAt !== undefined) {
    await clearMatchParticipantPointers(ctx, match);
    return null;
  }
  if (!openConnection(match)) return null;
  await saveDecisionNote(ctx, args, owner._id, "withdraw", "matchmaker_suggestion", {match});
  await ctx.db.patch(match._id, {status: "closed", matchmakerWithdrawnAt: Date.now(), matchmakerWithdrawnBy: owner._id, updatedAt: Date.now()});
  await clearMatchParticipantPointers(ctx, match);
  return null;
}});
export const closeConnection = mutation({args: {...applicantMatchArgs, ...decisionNoteArgs}, handler: async (ctx, args) => {
 const {owner, match} = await ownMatch(ctx, args.sessionHash, args.matchId);
 if (await decisionAlreadyRecorded(ctx, args, owner._id, "close_connection", {matchId: match._id})) return null;
 if (!openConnection(match) || released(match) || (await commitment(ctx, owner._id))?.matchId !== match._id) throw new Error("Connection unavailable");
 await saveDecisionNote(ctx, args, owner._id, "close_connection", "final_commitment", {match});
 await ctx.db.patch(match._id, {status: "closed", updatedAt: Date.now()});
 await clearMatchParticipantPointers(ctx, match);
 return null;
}});
export const reopenHeldConnection = mutation({args: applicantMatchArgs, handler: async (ctx, args) => {
 const {owner, match} = await ownMatch(ctx, args.sessionHash, args.matchId);
 if (!openConnection(match) || released(match) || await matchHoldStatus(ctx, match) !== "reopen_available") throw new Error("Connection unavailable");
 await ctx.db.patch(match._id, {finalHoldAt: undefined, maleMatchmakerApprovalAt: undefined, femaleMatchmakerApprovalAt: undefined,
  matchmakerConsentHistory: [...(match.matchmakerConsentHistory ?? []), {maleApprovalAt: match.maleMatchmakerApprovalAt, femaleApprovalAt: match.femaleMatchmakerApprovalAt, reopenedAt: Date.now(), reopenedBy: owner._id}], updatedAt: Date.now()});
 return null;
}});
export const followup = mutation({args: {...applicantMatchArgs, ...decisionNoteArgs, status: v.union(v.literal("contact_made"), v.literal("getting_to_know"), v.literal("not_proceeding"), v.literal("engaged"))}, handler: async (ctx, args) => {
  const {owner, match} = await ownMatch(ctx, args.sessionHash, args.matchId);
  if (args.status === "not_proceeding" && await decisionAlreadyRecorded(ctx, args, owner._id, "not_proceeding", {matchId: match._id})) return null;
  if (!released(match)) throw new Error("Contacts must be shared before a follow-up");
  if (args.status === "not_proceeding") await saveDecisionNote(ctx, args, owner._id, "not_proceeding", "contacts_released", { match });
  await ctx.db.patch(match._id, {[owner._id === match.maleRegistrationId ? "maleFollowup" : "femaleFollowup"]: {status: args.status, authorRegistrationId: owner._id, updatedAt: Date.now()}, updatedAt: Date.now()});
  return null;
}});
export const releaseContacts = mutation({args: {adminSecret: v.optional(v.string()), matchId: v.id("matches")}, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  const match = await ctx.db.get(args.matchId);
  if (!match || !manual(match)) throw new Error("Match unavailable");
  await releasePairContacts(ctx, match);
  return null;
}});
export const claimNotification = mutation({args: {adminSecret: v.optional(v.string()), matchId: v.id("matches"), recipientId: v.id("registrations")}, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  const cooldown = await ctx.db.query("settings").withIndex("by_key", q => q.eq("key", "matchmakerEmailCooldownUntil")).unique();
  if (cooldown && Number(cooldown.value) > Date.now()) return null;
  const m = await ctx.db.get(args.matchId);
  if (!m || !manual(m) || m.matchmakerPresentedAt === undefined || m.testResetAt !== undefined || !active(m) || ![m.maleRegistrationId, m.femaleRegistrationId].includes(args.recipientId)) throw new Error("Match unavailable");
  if (await matchHoldStatus(ctx, m)) return null;
  assertNotArchived(await ctx.db.get(m.maleRegistrationId));
  assertNotArchived(await ctx.db.get(m.femaleRegistrationId));
  const key = "matchmaker:" + m._id + ":" + args.recipientId;
  const delivery = await ctx.db.query("matchmakerNotifications").withIndex("by_key", q => q.eq("key", key)).unique();
  if (!delivery || delivery.status !== "pending") return null;
  const activationAt = await emailActivation(ctx);
  if (activationAt === null || delivery.activationAt !== activationAt || m.matchmakerPresentedAt <= activationAt || delivery.createdAt <= activationAt || released(m)) return null;
  const {male, female} = await assertParticipantsAvailable(ctx, m.maleRegistrationId, m.femaleRegistrationId, m._id);
  if ([male, female].some(p => p.backgroundMatchmakingOptIn !== true || p.profileCompletionStatus !== "completed" || (p.searchStatus ?? "active") !== "active")) return null;
  const p = await ctx.db.get(args.recipientId);
  if (!p || p.status !== "approved") throw new Error("Applicant unavailable");
  if (p.matchingEmailSuppressed) return null;
  await ctx.db.patch(delivery._id, {status: "claimed", claimedAt: Date.now()});
  return {deliveryId: delivery._id, key, email: p.email, name: p.name};
}});
export const recordNotification = mutation({args: {adminSecret: v.optional(v.string()), deliveryId: v.id("matchmakerNotifications"), sent: v.boolean(), retryAfterMs: v.optional(v.number())}, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  if (args.retryAfterMs !== undefined) {
    const setting = await ctx.db.query("settings").withIndex("by_key", q => q.eq("key", "matchmakerEmailCooldownUntil")).unique();
    const value = String(Math.max(Number(setting?.value ?? 0), Date.now() + Math.max(60000, args.retryAfterMs)));
    if (setting) await ctx.db.patch(setting._id, {value}); else await ctx.db.insert("settings", {key: "matchmakerEmailCooldownUntil", value});
  }
  const delivery = await ctx.db.get(args.deliveryId);
  if (!delivery || delivery.status !== "claimed") return null;
  await ctx.db.patch(delivery._id, {status: args.sent ? "sent" : "failed", completedAt: Date.now()});
  return null;
}});

export async function presentMatch(ctx: MutationCtx, args: {matchId: Id<"matches">; emailReady?: boolean}) {
    const match = await ctx.db.get(args.matchId);
    if (!match || !manual(match) || match.testResetAt !== undefined || !active(match)) throw new Error("Match unavailable");
    assertNotArchived(await ctx.db.get(match.maleRegistrationId));
    assertNotArchived(await ctx.db.get(match.femaleRegistrationId));
    if (match.matchmakerPresentedAt !== undefined) return {alreadyPresented: true};
    if (released(match)) throw new Error("Historical contact-shared matches cannot be presented again");
    const {male, female} = await assertParticipantsAvailable(ctx, match.maleRegistrationId, match.femaleRegistrationId, match._id);
    for (const p of [male, female]) {
      if (p.backgroundMatchmakingOptIn !== true) throw new Error("Both applicants must opt in to background matchmaking");
      if (p.profileCompletionStatus !== "completed" || (p.searchStatus ?? "active") !== "active") throw new Error("Both applicants must have complete profiles and be actively searching");
    }
    // Do not reclassify an applicant-origin connection as a recommendation.
    for (const [from, to] of [[male._id, female._id], [female._id, male._id]]) {
      for await (const interest of ctx.db.query("interests").withIndex("by_fromRegistrationId_and_toRegistrationId", q => q.eq("fromRegistrationId", from).eq("toRegistrationId", to))) {
        if (!interest.testReset && !["closed", "declined", "withdrawn"].includes(interest.status)) throw new Error("Use the existing applicant interest workflow");
      }
    }
    const now = Date.now();
    const activationAt = await emailActivation(ctx);
    const emailEligible = args.emailReady === true && activationAt !== null && now > activationAt;
    await ctx.db.patch(match._id, {matchmakerPresentedAt: now, status: "reviewing", updatedAt: now});
    for (const p of [male, female]) {
      const key = "matchmaker:" + match._id + ":" + p._id;
      if (!await ctx.db.query("matchmakerNotifications").withIndex("by_key", q => q.eq("key", key)).unique()) await ctx.db.insert("matchmakerNotifications", {matchId: match._id, recipientId: p._id, key, status: emailEligible ? "pending" : "failed", createdAt: now, ...(emailEligible ? {activationAt: activationAt!} : {})});
    }
    return {alreadyPresented: false};
}

export const setEmailPreference = mutation({args:{sessionHash:v.string(),suppressed:v.boolean()},handler:async(ctx,args)=>{const owner=await person(ctx,args.sessionHash);await ctx.db.patch(owner._id,{matchingEmailSuppressed:args.suppressed});return null;}});
