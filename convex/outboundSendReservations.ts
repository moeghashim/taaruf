import { v } from "convex/values";
import { mutation, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./adminAuthorization";
import { assertContactsNotRetired, isSecurityRetired } from "./registrationSecurity";
import { capabilityAllowed, profileCapabilityAllowed } from "./capabilitySecurity";

/** No TTL, lease reclamation, cancellation or automatic retry: a crash or ambiguous
 * provider result remains a deletion blocker until separately reconciled. Even
 * accepted sends retain their historical dependency; acceptance is not erasure proof. */
export async function hasOutboundSendReservation(ctx: QueryCtx, registrationId: Id<"registrations">) {
  return (await ctx.db.query("outboundSendReservations")
    .withIndex("by_registrationId", q => q.eq("registrationId", registrationId)).first()) !== null;
}

export const reserve = mutation({
  args: {
    adminSecret: v.string(), registrationId: v.id("registrations"), expectedEmail: v.string(),
    capability: v.union(
      v.object({ kind: v.literal("login"), tokenHash: v.string() }),
      v.object({ kind: v.literal("profile_link"), token: v.string() }),
    ),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const registration = await ctx.db.get(args.registrationId);
    const deleted = await ctx.db.query("deletedApplicants").withIndex("by_registrationId", q => q.eq("registrationId", args.registrationId)).first();
    if (!registration || deleted || isSecurityRetired(registration)) throw new Error("Send unavailable");
    if (registration.email !== args.expectedEmail) throw new Error("Email changed; refresh the profile");
    await assertContactsNotRetired(ctx, registration.email);
    if (args.capability.kind === "login") {
      const tokenHash = args.capability.tokenHash;
      const token = await ctx.db.query("applicantLoginTokens").withIndex("by_tokenHash", q => q.eq("tokenHash", tokenHash)).unique();
      if (!token || token.registrationId !== registration._id || token.consumedAt !== undefined || token.expiresAt <= Date.now() || !(await capabilityAllowed(ctx, token.createdAt))) throw new Error("Send capability unavailable");
    } else if (!args.capability.token || registration.profileAccessToken !== args.capability.token || !(await profileCapabilityAllowed(ctx, registration))) {
      throw new Error("Send capability unavailable");
    }
    // Reservation and deletion both read this identity and reservation index in
    // serializable transactions. Never send using only a previous query result.
    return await ctx.db.insert("outboundSendReservations", {
      registrationId: registration._id, kind: args.capability.kind,
      state: "unresolved", createdAt: Date.now(),
    });
  },
});

export const recordAccepted = mutation({
  args: { adminSecret: v.string(), reservationId: v.id("outboundSendReservations") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const row = await ctx.db.get(args.reservationId);
    if (!row) throw new Error("Send reservation missing");
    if (row.state === "accepted") return null;
    await ctx.db.patch(row._id, { state: "accepted", acceptedAt: Date.now() });
    return null;
  },
});
