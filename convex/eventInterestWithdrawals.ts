import { MANUAL_ADMIN_EVENT_CODE } from "./eventRules";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export const EVENT_WITHDRAWAL_LIMIT = 3;

// Non-event introductions use a required sentinel event ID, not an absent ID.
export async function isCountedWithdrawalEvent(ctx: QueryCtx | MutationCtx, eventId: Id<"events">) {
  return (await ctx.db.get(eventId))?.eventCode !== MANUAL_ADMIN_EVENT_CODE;
}

export async function eventWithdrawalCount(ctx: QueryCtx | MutationCtx, registrationId: Id<"registrations">, eventId: Id<"events">) {
  return (await ctx.db.query("eventInterestWithdrawals").withIndex("by_registrationId_and_eventId", q => q.eq("registrationId", registrationId).eq("eventId", eventId)).unique())?.count ?? 0;
}

// Called only after eligibility checks, in the withdrawal/refund transaction.
// The indexed read conflicts with concurrent inserts/updates in Convex OCC.
export async function consumeEventWithdrawal(ctx: MutationCtx, registrationId: Id<"registrations">, eventId: Id<"events">) {
  const row = await ctx.db.query("eventInterestWithdrawals").withIndex("by_registrationId_and_eventId", q => q.eq("registrationId", registrationId).eq("eventId", eventId)).unique();
  const count = row?.count ?? 0;
  if (count >= EVENT_WITHDRAWAL_LIMIT) throw new Error("You have used all 3 withdrawals for this event. This interest has not been withdrawn and no submission slot has been returned.");
  if (row) await ctx.db.patch(row._id, { count: count + 1, updatedAt: Date.now() });
  else await ctx.db.insert("eventInterestWithdrawals", { registrationId, eventId, count: 1, updatedAt: Date.now() });
}
