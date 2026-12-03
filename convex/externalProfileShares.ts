import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./adminAuthorization";
import { isSecurityRetired } from "./registrationSecurity";
import { capabilityAllowed } from "./capabilitySecurity";
import { currentAge } from "./birthdays";
import type { Doc } from "./_generated/dataModel";
const WEEK = 604800000;
function eligible(owner: Doc<"registrations"> | null) {
  return owner && owner.status === "approved" && owner.profileCompletionStatus === "completed" &&
    owner.archivedAt === undefined && !isSecurityRetired(owner);
}
export const issue338 = internalMutation({
  args: { adminSecret: v.optional(v.string()), tokenHash: v.string(), ownerConsentConfirmed: v.boolean() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    if (!args.ownerConsentConfirmed) throw new Error("Explicit owner authorization required");
    if (!/^[a-f0-9]{64}$/.test(args.tokenHash)) throw new Error("Invalid token hash");
    const owner = await ctx.db.query("registrations").withIndex("by_publicApplicantNumber", q => q.eq("publicApplicantNumber", 338)).unique();
    const now = Date.now();
    if (!eligible(owner) || !await capabilityAllowed(ctx, now)) throw new Error("Profile unavailable");
    if (await ctx.db.query("externalProfileShares").withIndex("by_tokenHash", q => q.eq("tokenHash", args.tokenHash)).unique()) throw new Error("Fresh token required");
    const expiresAt = now + WEEK;
    const id = await ctx.db.insert("externalProfileShares", { ownerRegistrationId: owner!._id, tokenHash: args.tokenHash, createdAt: now, expiresAt, ownerConsentConfirmed: true });
    return { id, expiresAt };
  },
});
// Server-only bridge: the hash is never an alternative public bearer credential.
export const read = mutation({
  args: { adminSecret: v.optional(v.string()), tokenHash: v.string(), imageIndex: v.optional(v.number()) },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const share = await ctx.db.query("externalProfileShares").withIndex("by_tokenHash", q => q.eq("tokenHash", args.tokenHash)).unique();
    if (!share || !share.ownerConsentConfirmed || share.consentRevokedAt !== undefined || Date.now() >= share.expiresAt || share.expiresAt !== share.createdAt + WEEK || !await capabilityAllowed(ctx, share.createdAt)) return null;
    const owner = await ctx.db.get(share.ownerRegistrationId);
    if (!eligible(owner) || !owner || owner.publicApplicantNumber !== 338 || (owner.lastRestoredArchivedAt !== undefined && share.createdAt <= owner.lastRestoredArchivedAt)) return null;
    const photosAllowed = !!share.externalPhotoConsent && share.externalPhotoConsentRevokedAt === undefined && owner.photoSharingPermission === "yes";
    const imageIds = photosAllowed ? owner.imageStorageIds ?? [] : [];
    if (args.imageIndex !== undefined) {
      if (!Number.isSafeInteger(args.imageIndex) || args.imageIndex < 0 || args.imageIndex >= imageIds.length) return null;
      const mediaUrl = await ctx.storage.getUrl(imageIds[args.imageIndex]);
      return mediaUrl ? { expiresAt: share.expiresAt, mediaUrl, imageIndex: args.imageIndex } : null;
    }
    // Explicit text allowlist; withhold contact-like free text rather than exposing it.
    const text = (value: string | undefined) => value && !/[@]|https?:|www\.|(?:\+?\d[\s().-]*){7,}/i.test(value) ? value : null;
    return { expiresAt: share.expiresAt, photoCount: imageIds.length, profile: { name: text(owner.name), bio: text(owner.shareableBio), career: text(owner.job), lookingFor: [owner.spouseRequirement1, owner.spouseRequirement2, owner.spouseRequirement3].map(text).filter((value): value is string => value !== null), age: await currentAge(ctx, owner), gender: owner.gender, prayerCommitment: owner.prayerCommitment ?? null } };
  },
});

// Append-once attestation on an existing grant, never applicant impersonation.
export const record338PhotoConsent = internalMutation({
  args: { adminSecret: v.optional(v.string()), grantId: v.id("externalProfileShares"), tokenHash: v.string(), expectedExpiresAt: v.number(), reporter: v.literal("Layla"), statement: v.literal("reports applicant consent"), messageId: v.literal("7897"), inReplyTo: v.literal("7895"), reportedAt: v.literal("2026-12-03T21:39:00Z") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const share = await ctx.db.get(args.grantId);
    if (!share || share.tokenHash !== args.tokenHash || share.expiresAt !== args.expectedExpiresAt || share.expiresAt !== share.createdAt + WEEK || Date.now() >= share.expiresAt || !share.ownerConsentConfirmed || share.consentRevokedAt !== undefined || share.externalPhotoConsentRevokedAt !== undefined || !await capabilityAllowed(ctx, share.createdAt)) throw new Error("Grant unavailable");
    const owner = await ctx.db.get(share.ownerRegistrationId);
    if (!eligible(owner) || !owner || owner.publicApplicantNumber !== 338 || owner.photoSharingPermission !== "yes" || (owner.lastRestoredArchivedAt !== undefined && share.createdAt <= owner.lastRestoredArchivedAt)) throw new Error("Profile unavailable");
    if (share.externalPhotoConsent) return { recorded: false };
    await ctx.db.patch(share._id, { externalPhotoConsent: { reporter: args.reporter, statement: args.statement, messageId: args.messageId, inReplyTo: args.inReplyTo, reportedAt: args.reportedAt, recordedAt: Date.now(), actor: "authenticated_shared_admin" } });
    return { recorded: true };
  },
});
