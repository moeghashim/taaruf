import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { sessionAllowed, profileCapabilityAllowed } from "./capabilitySecurity";
import { action, internalMutation, mutation, query } from "./guardedServer";
import { v } from "convex/values";
import { requireAdmin } from "./adminAuthorization";
import type { QueryCtx, MutationCtx } from "./_generated/server";
const credentials = { sessionHash: v.optional(v.string()), profileToken: v.optional(v.string()), signupCapabilityHash: v.optional(v.string()) };
async function resolveOwner(ctx: QueryCtx | MutationCtx, args: { sessionHash?: string; profileToken?: string; signupCapabilityHash?: string }) {
  if ([args.sessionHash, args.profileToken, args.signupCapabilityHash].filter(Boolean).length !== 1) throw new Error("Unauthorized");
  if (args.sessionHash) {
    const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", args.sessionHash!)).unique();
    if (!session || !(await sessionAllowed(ctx, session)) || !await ctx.db.get(session.registrationId)) throw new Error("Unauthorized");
    if (await ctx.db.query("deletedApplicants").withIndex("by_registrationId", q => q.eq("registrationId", session.registrationId)).first()) throw new Error("Unauthorized");
    return { registrationId: session.registrationId };
  }
  if (args.profileToken) {
    const registration = await ctx.db.query("registrations").withIndex("by_profileAccessToken", q => q.eq("profileAccessToken", args.profileToken!)).unique();
    if (!registration || !(await profileCapabilityAllowed(ctx, registration))) throw new Error("Unauthorized");
    if (await ctx.db.query("deletedApplicants").withIndex("by_registrationId", q => q.eq("registrationId", registration._id)).first()) throw new Error("Unauthorized");
    return { registrationId: registration._id };
  }
  if (!/^[a-f0-9]{64}$/.test(args.signupCapabilityHash!)) throw new Error("Unauthorized");
  return { signupCapabilityHash: args.signupCapabilityHash };
}
export const authorize = query({
  args: { adminSecret: v.optional(v.string()), ...credentials },
  handler: async (ctx, args) => { requireAdmin(args.adminSecret); await resolveOwner(ctx, args); return true; },
});
/** Only the server that uploaded actual bytes can record their returned storage ID. */
export const record = mutation({
  args: { adminSecret: v.optional(v.string()), storageId: v.id("_storage"), ...credentials },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const owner = await resolveOwner(ctx, args);
    const metadata = await ctx.db.system.get(args.storageId);
    if (!metadata || metadata.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(metadata.contentType ?? "")) throw new Error("Invalid image");
    if (await ctx.db.query("photoUploads").withIndex("by_storageId", q => q.eq("storageId", args.storageId)).unique()) throw new Error("Upload already recorded");
    await ctx.db.insert("photoUploads", { storageId: args.storageId, ...owner, createdAt: Date.now() });
    return null;
  },
});

// No external reusable capability is issued. An unresolved execution is retained
// across every store/receipt crash window; only atomic ledger completion removes it.
export const prepareStore = internalMutation({
  args: credentials,
  handler: async (ctx, args) => {
    const owner = await resolveOwner(ctx, args);
    const attemptId = await ctx.db.insert("outboundExecutions", {
      key: "server-photo:" + (owner.registrationId ?? owner.signupCapabilityHash) + ":" + crypto.randomUUID(), family: "server-photo-store",
      state: "unresolved", createdAt: Date.now(),
      registrationIds: owner.registrationId ? [owner.registrationId] : [],
    });
    return { attemptId, owner };
  },
});
export const finishStore = internalMutation({
  args: { attemptId: v.id("outboundExecutions"), storageId: v.id("_storage"), ...credentials },
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.family !== "server-photo-store") throw new Error("Upload attempt unavailable");
    const owner = await resolveOwner(ctx, args);
    if (!attempt.key.startsWith("server-photo:" + (owner.registrationId ?? owner.signupCapabilityHash) + ":")) throw new Error("Upload owner changed");
    if (JSON.stringify(attempt.registrationIds) !== JSON.stringify(owner.registrationId ? [owner.registrationId] : [])) throw new Error("Upload owner changed");
    const metadata = await ctx.db.system.get(args.storageId);
    if (!metadata || metadata.size > 5 * 1024 * 1024) throw new Error("Invalid image");
    if (await ctx.db.query("photoUploads").withIndex("by_storageId", q => q.eq("storageId", args.storageId)).unique()) throw new Error("Upload already recorded");
    await ctx.db.insert("photoUploads", { storageId: args.storageId, ...owner, createdAt: Date.now() });
    await ctx.db.delete(attempt._id);
    return args.storageId;
  },
});
export const store = action({
  args: { adminSecret: v.string(), bytes: v.bytes(), contentType: v.string(), ...credentials },
  handler: async (ctx, args): Promise<Id<"_storage">> => {
    requireAdmin(args.adminSecret);
    const bytes = new Uint8Array(args.bytes);
    const type = args.contentType;
    const valid = type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : type === "image/png" ? [137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b)
      : type === "image/webp" && String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
    if (!valid || bytes.length > 5 * 1024 * 1024) throw new Error("Invalid image");
    const credentials = { sessionHash: args.sessionHash, profileToken: args.profileToken, signupCapabilityHash: args.signupCapabilityHash };
    const { attemptId } = await ctx.runMutation(internal.photoUploads.prepareStore, credentials);
    const storageId = await ctx.storage.store(new Blob([args.bytes], { type }));
    return await ctx.runMutation(internal.photoUploads.finishStore, { ...credentials, attemptId, storageId });
  },
});
