import { mutation, query } from "./_generated/server";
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
export const issue = mutation({
  args: { adminSecret: v.optional(v.string()), ownerRegistrationId: v.id("registrations"), tokenHash: v.string(), lifetimeMs: v.optional(v.number()), ownerConsentConfirmed: v.boolean() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const lifetime = args.lifetimeMs ?? WEEK;
    if (!Number.isSafeInteger(lifetime) || lifetime <= 0 || lifetime > WEEK) throw new Error("Expiry must be within seven days");
    if (!args.ownerConsentConfirmed) throw new Error("Explicit owner authorization required");
    if (!/^[a-f0-9]{64}$/.test(args.tokenHash)) throw new Error("Invalid token hash");
    const owner = await ctx.db.get(args.ownerRegistrationId);
    const now = Date.now();
    if (!eligible(owner) || !await capabilityAllowed(ctx, now)) throw new Error("Profile unavailable");
    if (await ctx.db.query("externalProfileShares").withIndex("by_tokenHash", q => q.eq("tokenHash", args.tokenHash)).unique()) throw new Error("Fresh token required");
    const expiresAt = now + lifetime;
    const id = await ctx.db.insert("externalProfileShares", { ownerRegistrationId: args.ownerRegistrationId, tokenHash: args.tokenHash, createdAt: now, expiresAt, ownerConsentConfirmed: true });
    return { id, expiresAt };
  },
});
export const revoke = mutation({
  args: { adminSecret: v.optional(v.string()), id: v.id("externalProfileShares") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const share = await ctx.db.get(args.id);
    if (share && share.revokedAt === undefined) await ctx.db.patch(share._id, { revokedAt: Date.now(), consentRevokedAt: Date.now() });
    return null;
  },
});
// Server-only bridge: the hash is never an alternative public bearer credential.
export const read = query({
  args: { adminSecret: v.optional(v.string()), tokenHash: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const share = await ctx.db.query("externalProfileShares").withIndex("by_tokenHash", q => q.eq("tokenHash", args.tokenHash)).unique();
    if (!share || share.revokedAt !== undefined || !share.ownerConsentConfirmed || share.consentRevokedAt !== undefined || Date.now() >= share.expiresAt || share.expiresAt > share.createdAt + WEEK || !await capabilityAllowed(ctx, share.createdAt)) return null;
    const owner = await ctx.db.get(share.ownerRegistrationId);
    if (!eligible(owner) || !owner || (owner.lastRestoredArchivedAt !== undefined && share.createdAt <= owner.lastRestoredArchivedAt)) return null;
    // Deliberate minimal allowlist: no free text, names, bio, contacts or media.
    return { expiresAt: share.expiresAt, profile: { age: await currentAge(ctx, owner), gender: owner.gender, prayerCommitment: owner.prayerCommitment ?? null } };
  },
});
