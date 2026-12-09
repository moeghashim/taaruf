import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { canAccessEvent } from "./eventAccess";

/** Current audience is additive to consent/lifecycle checks, never a grant.
 * Follow only explicit provenance; unrelated same-pair manual relationships stay independent.
 * Check both participants: a surviving bearer/session cannot disclose a removed person's relationship.
 */
export async function relationshipEventAccess(ctx: QueryCtx, source: Doc<"interests">): Promise<boolean> {
  const pending = [source];
  const seen = new Set<string>();
  while (pending.length) {
    const interest = pending.pop()!;
    if (seen.has(interest._id)) continue;
    if (seen.size >= 100) return false;
    seen.add(interest._id);
    const event = await ctx.db.get(interest.eventId);
    const from = await ctx.db.get(interest.fromRegistrationId);
    const to = await ctx.db.get(interest.toRegistrationId);
    if (!canAccessEvent(event, from) || !canAccessEvent(event, to)) return false;
    if (interest.canonicalInterestId) {
      const canonical = await ctx.db.get(interest.canonicalInterestId);
      if (!canonical) return false;
      pending.push(canonical);
    }
    if (interest.matchId) {
      const match = await ctx.db.get(interest.matchId);
      // Preserve the existing safe legacy/default orphan projection. A private
      // relationship with missing provenance still fails closed. Lifecycle and
      // consent guards independently deny actions on missing matches.
      if (!match) {
        if (event?.visibility === "selected") return false;
        continue;
      }
      if (match.interestId) {
        const primary = await ctx.db.get(match.interestId);
        if (!primary) return false;
        pending.push(primary);
      }
      const linked = await ctx.db.query("interests").withIndex("by_matchId", q => q.eq("matchId", interest.matchId)).take(101);
      if (linked.length > 100) return false;
      pending.push(...linked.filter(row => !seen.has(row._id)));
    }
  }
  return true;
}
export async function requireRelationshipEventAccess(ctx: QueryCtx, interest: Doc<"interests">) {
  if (!await relationshipEventAccess(ctx, interest)) throw new Error("Connection unavailable");
}
