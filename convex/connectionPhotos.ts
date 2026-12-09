import { connectionPhotoSelector } from "../src/lib/connection-photo";
import { requireRelationshipEventAccess } from "./eventRelationshipAccess";
import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin } from "./adminAuthorization";
import { sessionAllowed } from "./capabilitySecurity";
import { isSecurityRetired } from "./registrationSecurity";
import { holdStatus, matchHoldStatus } from "./finalCommitment";
import { aliases, assertCanonicalAction } from "./reciprocalConnection";
import { active as activeFemale, checkReviewToken } from "./femaleInterestWorkflow";
import { assertMatchInterest, linkedFlows } from "./contactGate";

/** Server bridge only. Never call from browser code or serialize this result to it. */
export const resolve = query({
  args: { adminSecret: v.string(), sessionHash: v.string(), interestId: v.optional(v.id("interests")), matchId: v.optional(v.id("matches")), photo: v.string(), reviewTokenHash: v.optional(v.string()) },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const deny = (): never => { throw new Error("Photo unavailable"); };
    if (!!args.interestId === !!args.matchId) return deny();
    const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", args.sessionHash)).unique();
    if (!session || !await sessionAllowed(ctx, session)) throw new Error("Unauthorized");
    const viewer = await ctx.db.get(session.registrationId);
    if (!viewer || viewer.archivedAt !== undefined || isSecurityRetired(viewer)) return deny();
    let partnerId;
    let allowed = false;
    let createdAt: number;
    if (args.interestId) {
      const row = await ctx.db.get(args.interestId);
      if (!row || row.testReset || row.adminRemovedAt !== undefined || ["closed", "declined", "withdrawn"].includes(row.status) || ![row.fromRegistrationId, row.toRegistrationId].includes(viewer._id) || row.fromRegistrationId === row.toRegistrationId || await holdStatus(ctx, row)) return deny();
      await requireRelationshipEventAccess(ctx, row);
      await assertCanonicalAction(ctx, row);
      const linked = await aliases(ctx, row);
      if (linked.some(a => a.eventId !== row.eventId || a.fromRegistrationId !== row.toRegistrationId || a.toRegistrationId !== row.fromRegistrationId || a.adminRemovedAt !== undefined || !!a.femaleWorkflow || a.canonicalInterestId !== row._id)) return deny();
      // Each linked receipt can carry an independent durable hold.
      for (const alias of linked) if (await holdStatus(ctx, alias)) return deny();
      const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", row._id)).unique();
      if (!flow || flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId || ["closed", "declined"].includes(flow.flowStatus)) return deny();
      if (row.matchId) {
        const match = await ctx.db.get(row.matchId);
        if (!match || match.testResetAt !== undefined || match.matchmakerWithdrawnAt !== undefined || ["closed", "declined"].includes(match.status) || await matchHoldStatus(ctx, match)) return deny();
        assertMatchInterest(match, row);
        await linkedFlows(ctx, row);
      }
      partnerId = viewer._id === row.fromRegistrationId ? row.toRegistrationId : row.fromRegistrationId;
      const partner = await ctx.db.get(partnerId);
      if (!partner) return deny();
      createdAt = row.createdAt;
      if (row.femaleWorkflow) {
        const data = await activeFemale(ctx, row._id, true);
        const w = data.workflow;
        if (viewer.status !== "approved" || (viewer._id === data.brother._id && (w.state === "private_documented" || !w.reviewTokenHash))) return deny();
        // Supplied token remains bound to the exact issue/cycle, even for sisters.
        if (args.reviewTokenHash !== undefined) checkReviewToken(row, args.reviewTokenHash);
        if (viewer._id === data.brother._id && w.state === "awaiting_brother_review" && (!w.reviewExpiresAt || w.reviewExpiresAt <= Date.now())) return deny();
        const grant = viewer._id === data.brother._id ? row : linked[0];
        allowed = grant ? grant.senderPhotoConsent === "yes" && grant.senderPhotoConsentRevokedAt === undefined : partner.photoSharingPermission === "yes" || (flow.photoDecision === "approved" && flow.photoRequestedByRegistrationId === viewer._id);
      } else {
        if (args.reviewTokenHash !== undefined || linked.length) return deny();
        const outbound = viewer._id === row.fromRegistrationId;
        const visible = outbound ? (viewer.gender === "male" && row.visibility !== "internal_only") || (viewer.gender === "female" && row.visibility === "internal_only") : row.visibility !== "internal_only" && (viewer.gender === "female" || !!flow.contactSharedAt);
        const explicit = !outbound ? row.senderPhotoConsent : undefined;
        allowed = visible && (explicit !== undefined ? explicit === "yes" && row.senderPhotoConsentRevokedAt === undefined : partner.photoSharingPermission === "yes" || (flow.photoDecision === "approved" && flow.photoRequestedByRegistrationId === viewer._id));
      }
    } else {
      const match = await ctx.db.get(args.matchId!);
      if (!match || args.reviewTokenHash !== undefined || match.interestId || !(match.interestType === "admin_suggested" || match.initiatedBy === "admin_recommendation") || match.testResetAt !== undefined || match.matchmakerWithdrawnAt !== undefined || ["closed", "declined"].includes(match.status) || match.closedReason === "participant_archived" || match.maleRegistrationId === match.femaleRegistrationId || ![match.maleRegistrationId, match.femaleRegistrationId].includes(viewer._id) || await matchHoldStatus(ctx, match)) return deny();
      const released = match.contactGate === "contacts_released" || match.adminReleasedAt !== undefined || match.status === "contact_shared" || match.contactSharedNotificationSentAt !== undefined;
      if ((match.matchmakerPresentedAt === undefined && !released) || (match.status === "paused" && !released)) return deny();
      partnerId = viewer._id === match.maleRegistrationId ? match.femaleRegistrationId : match.maleRegistrationId;
      createdAt = match.createdAt;
      allowed = (await ctx.db.get(partnerId))?.photoSharingPermission === "yes";
    }
    const partner = await ctx.db.get(partnerId);
    if (!allowed || !partner || [viewer, partner].some(p => p.archivedAt !== undefined || isSecurityRetired(p) || (p.lastRestoredArchivedAt !== undefined && createdAt <= p.lastRestoredArchivedAt))) return deny();
    const scope = args.interestId ? {interestId: args.interestId} : {matchId: args.matchId!};
    const storageId = partner.imageStorageIds?.find(id => connectionPhotoSelector(scope, id) === args.photo);
    if (!storageId) return deny();
    return await ctx.storage.getUrl(storageId);
  },
});
