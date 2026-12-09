import { connectionPhotoUrl, connectionPhotoSelector } from "../src/lib/connection-photo";
import { linkedFlows } from "./contactGate";
import { conflictingCommitment, holdStatus, matchHoldStatus } from "./finalCommitment";
import { relationshipEventAccess } from "./eventRelationshipAccess";
import { isSecurityRetired } from "./registrationSecurity";
import { interestBioVisible } from "./bioVisibility";
import { isManualMatchDraft } from "../src/lib/manual-match-draft";
import { currentAge, withCurrentAge } from "./birthdays";
import { capabilityAllowed } from "./capabilitySecurity";
import { requireAdmin, withoutCapabilities } from "./adminAuthorization";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

type ShareScope = Pick<Doc<"profileShares">, "ownerRegistrationId" | "recipientRegistrationId" | "interestId" | "matchId">;
async function resolvedInterest(ctx: QueryCtx, share: ShareScope & { createdAt: number }): Promise<Doc<"interests"> | null | false> {
  if (!share.interestId && !share.matchId && await conflictingCommitment(ctx, [share.ownerRegistrationId, share.recipientRegistrationId])) return false;
  if (share.ownerRegistrationId === share.recipientRegistrationId) return false;
  // Only context-free shares need the pair guard; preserve legitimate linked history.
  if (!share.interestId && !share.matchId) {
  // Lifecycle shares must bind to matchId so withdrawal remains enforceable.
  // Preserve genuinely older shares; never infer their origin from a later match.
  for await (const match of ctx.db.query("matches").withIndex("by_maleRegistrationId", q => q.eq("maleRegistrationId", share.ownerRegistrationId))) {
    if (match.femaleRegistrationId === share.recipientRegistrationId && (isManualMatchDraft(match) || match.matchmakerPresentedAt !== undefined) && share.createdAt >= match.createdAt) return false;
  }
  for await (const match of ctx.db.query("matches").withIndex("by_femaleRegistrationId", q => q.eq("femaleRegistrationId", share.ownerRegistrationId))) {
    if (match.maleRegistrationId === share.recipientRegistrationId && (isManualMatchDraft(match) || match.matchmakerPresentedAt !== undefined) && share.createdAt >= match.createdAt) return false;
  }
  }
  let interestId = share.interestId;
  const boundInterest = interestId ? await ctx.db.get(interestId) : null;
  if (interestId && !boundInterest) return false;
  const matchId = share.matchId ?? boundInterest?.matchId;
  if (share.matchId && boundInterest && boundInterest.matchId !== share.matchId) return false;
  if (matchId) {
    const match = await ctx.db.get(matchId);
    if (isManualMatchDraft(match)) return false;
    if (match && (await matchHoldStatus(ctx, match) || match.matchmakerConsentHistory?.some(cycle => share.createdAt <= cycle.reopenedAt))) return false;
    if (!match || match.testResetAt !== undefined || ["closed", "declined"].includes(match.status)) return false;
    if (![match.maleRegistrationId, match.femaleRegistrationId].includes(share.ownerRegistrationId) ||
        ![match.maleRegistrationId, match.femaleRegistrationId].includes(share.recipientRegistrationId)) return false;
    interestId ??= match.interestId;
  }
  if (interestId) {
    const interest = boundInterest ?? await ctx.db.get(interestId);
    if (!interest || interest.canonicalInterestId || interest.testReset || interest.visibility === "internal_only" ||
        ["closed", "declined", "withdrawn"].includes(interest.status)) return false;
    if (![interest.fromRegistrationId, interest.toRegistrationId].includes(share.ownerRegistrationId) ||
        ![interest.fromRegistrationId, interest.toRegistrationId].includes(share.recipientRegistrationId)) return false;
    if (interest.matchId !== matchId) return false;
    if (matchId) {
      try { await linkedFlows(ctx, interest); } catch { return false; }
    }
    if (await holdStatus(ctx, interest) || (interest.finalReopenedAt !== undefined && share.createdAt <= interest.finalReopenedAt)) return false;
    return interest;
  }
  // A context-free bearer share must never bypass a recipient-specific choice or private lifecycle.
  for (const [from, to] of [[share.ownerRegistrationId, share.recipientRegistrationId], [share.recipientRegistrationId, share.ownerRegistrationId]]) {
    const interests = await ctx.db.query("interests").withIndex("by_fromRegistrationId_and_toRegistrationId", q => q.eq("fromRegistrationId", from).eq("toRegistrationId", to)).take(1001);
    if (interests.length > 1000 || interests.some(row => row.finalHoldAt !== undefined || row.finalReopenedAt !== undefined || row.senderPhotoConsent !== undefined || row.senderPhotoConsentRevokedAt !== undefined || row.testReset || row.visibility === "internal_only" || ["closed", "declined", "withdrawn"].includes(row.status))) return false;
  }
  return null;
}
async function available(ctx: QueryCtx, share: Doc<"profileShares">, administrative = false) {
  // Historical decisions remain intact, but neither archived participant may
  // retain a live bearer capability (including context-free declined shares).
  const [owner, recipient] = await Promise.all([
    ctx.db.get(share.ownerRegistrationId), ctx.db.get(share.recipientRegistrationId),
  ]);
  if (!owner || !recipient || (owner.archivedAt !== undefined || isSecurityRetired(owner)) || (recipient.archivedAt !== undefined || isSecurityRetired(recipient))) return false;
  // Restoration must not reactivate historical bearer links, even declined ones.
  if ([owner, recipient].some(person => person.lastRestoredArchivedAt !== undefined && share.createdAt <= person.lastRestoredArchivedAt!)) return false;
  const interest = await resolvedInterest(ctx, share);
  if (!administrative && interest && !await relationshipEventAccess(ctx, interest)) return false;
  return await capabilityAllowed(ctx, share.createdAt) && share.revokedAt === undefined && share.status !== "closed" && interest !== false;
}
async function imagesAllowed(ctx: QueryCtx, share: ShareScope & { includeImages: boolean; createdAt: number }, owner: Doc<"registrations"> | null) {
  if (!share.includeImages || !owner) return false;
  const interest = await resolvedInterest(ctx, share);
  if (interest === false) return false;
  if (interest?.fromRegistrationId === owner._id && interest.senderPhotoConsent !== undefined) {
    return interest.senderPhotoConsent === "yes" && interest.senderPhotoConsentRevokedAt === undefined;
  }
  return owner.photoSharingPermission === "yes";
}

import { assertProfileCompleted, getRegistrationOrThrow, assertMatchingParticipants } from "./interestRules";

export const getAll = query({
  args: { adminSecret: v.optional(v.string()),},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const candidates = await ctx.db.query("profileShares").take(1000);
    const shares = [];
    for (const share of candidates) if (await available(ctx, share, true)) shares.push(share);

    return withoutCapabilities(await Promise.all(
      shares.map(async (share) => {
        const owner = await ctx.db.get(share.ownerRegistrationId);
        const recipient = await ctx.db.get(share.recipientRegistrationId);

        return {
          ...share,
          owner: await withCurrentAge(ctx, owner),
          recipient: await withCurrentAge(ctx, recipient),
        };
      })
    ));
  },
});

export const create = mutation({
  args: { adminSecret: v.optional(v.string()),
    ownerRegistrationId: v.id("registrations"),
    recipientRegistrationId: v.id("registrations"),
    includeImages: v.boolean(),
    shareToken: v.string(),
    interestId: v.optional(v.id("interests")),
    matchId: v.optional(v.id("matches")),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const now = Date.now();
    const issuance = { ...args, createdAt: now };
    if (await resolvedInterest(ctx, issuance) === false) throw new Error("Share context is unavailable; select the active interest");
    await assertMatchingParticipants(ctx, args.ownerRegistrationId, args.recipientRegistrationId);
    const ownerRegistration = await getRegistrationOrThrow(ctx, args.ownerRegistrationId);
    assertProfileCompleted(ownerRegistration, "Profile owner");
    if (args.includeImages && !(await imagesAllowed(ctx, issuance, ownerRegistration))) throw new Error("Photo sharing requires explicit owner consent");

    if (await ctx.db.query("profileShares").withIndex("by_shareToken", q => q.eq("shareToken", args.shareToken)).first()) throw new Error("Use a fresh share token");
    return await ctx.db.insert("profileShares", {
      ownerRegistrationId: args.ownerRegistrationId,
      recipientRegistrationId: args.recipientRegistrationId,
      includeImages: args.includeImages,
      status: "shared",
      shareToken: args.shareToken,
      interestId: args.interestId,
      matchId: args.matchId,
      sentAt: now,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const getByShareToken = query({
  args: {
    shareToken: v.string(),
  },
  handler: async (ctx, args) => {
    const share = await ctx.db
      .query("profileShares")
      .withIndex("by_shareToken", (q) => q.eq("shareToken", args.shareToken))
      .first();

    if (!share || !(await available(ctx, share))) return null;

    const owner = await ctx.db.get(share.ownerRegistrationId);
    const recipient = await ctx.db.get(share.recipientRegistrationId);

    const linkedInterest = await resolvedInterest(ctx, share);
    // Exact linked interest only: a reverse/event sibling never grants bio access.
    // Standalone legacy grants have no attributable interest; preserve them pending explicit migration.
    // Manual matchmaker presentations are a separate lifecycle, unchanged here.
    const bioVisible = linkedInterest ? await interestBioVisible(ctx, linkedInterest) : linkedInterest === null;
    const includeImages = await imagesAllowed(ctx, share, owner);
    const images = includeImages ? (owner?.imageStorageIds ?? []).map(storageId => ({ url: connectionPhotoUrl({shareToken: args.shareToken}, storageId) })) : [];
    return {
      images,
      includeImages,
      status: share.status,
      owner: owner ? {
        age: await currentAge(ctx, owner), gender: owner.gender, maritalStatus: owner.maritalStatus,
        education: owner.education, job: owner.job, ethnicity: owner.ethnicity,
        prayerCommitment: owner.prayerCommitment, hijabResponse: owner.hijabResponse,
        spouseRequirement1: owner.spouseRequirement1, spouseRequirement2: owner.spouseRequirement2,
        spouseRequirement3: owner.spouseRequirement3, shareableBio: bioVisible ? owner.shareableBio : undefined,
        photoSharingPermission: owner.photoSharingPermission,
      } : null,
      recipient: recipient ? { name: recipient.name } : null,
    };
  },
});

export const markViewed = mutation({
  args: {
    shareToken: v.string(),
  },
  handler: async (ctx, args) => {
    const share = await ctx.db
      .query("profileShares")
      .withIndex("by_shareToken", (q) => q.eq("shareToken", args.shareToken))
      .first();

    if (!share || !(await available(ctx, share))) {
      throw new Error("Shared profile not found");
    }

    await ctx.db.patch(share._id, {
      status: share.status === "shared" ? "viewed" : share.status,
      viewedAt: share.viewedAt ?? Date.now(),
      updatedAt: Date.now(),
    });

    return share._id;
  },
});

export const resolvePhoto = query({
  args: { adminSecret: v.optional(v.string()), shareToken: v.string(), photo: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const share = await ctx.db.query("profileShares").withIndex("by_shareToken", q => q.eq("shareToken", args.shareToken)).unique();
    if (!share || !await available(ctx, share)) return null;
    const owner = await ctx.db.get(share.ownerRegistrationId);
    if (!owner || !await imagesAllowed(ctx, share, owner)) return null;
    const storageId = owner.imageStorageIds?.find(id => connectionPhotoSelector({shareToken: args.shareToken}, id) === args.photo);
    return storageId ? await ctx.storage.getUrl(storageId) : null;
  },
});
