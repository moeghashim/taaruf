import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { hasBlockingMatch } from "./matchAvailability";
import { assertMatchInterest } from "./contactGate";

/** Admin-only, read-only availability, independent of review/consent history.
 * Unknown identity is not positive evidence of an active-match blocker.
 * Reuse enforcement's pointer/index semantics; never change eligibility here.
 */
export async function workbenchAvailability(ctx: QueryCtx, source: Doc<"interests">): Promise<boolean> {
  const terminal = (i: Doc<"interests">) => !!i.testReset || i.adminRemovedAt !== undefined || ["closed", "declined", "withdrawn"].includes(i.status) || i.adminStatus === "declined" || ["declined", "revoked", "contacts_released"].includes(i.femaleWorkflow?.state ?? "");
  if (terminal(source)) return false;
  let interest = source;
  if (source.canonicalInterestId) {
    const canonical = await ctx.db.get(source.canonicalInterestId);
    if (!canonical || canonical.canonicalInterestId || canonical.eventId !== source.eventId || canonical.fromRegistrationId !== source.toRegistrationId || canonical.toRegistrationId !== source.fromRegistrationId || terminal(canonical)) return false;
    interest = canonical;
  }
  const match = interest.matchId ? await ctx.db.get(interest.matchId) : null;
  if (match) {
    try { assertMatchInterest(match, interest); } catch { return false; }
    if (match.testResetAt !== undefined || ["closed", "declined", "contact_shared"].includes(match.status) || match.contactGate === "contacts_released" || match.adminReleasedAt !== undefined) return false;
  }
  // A terminal flow is history even when its interest status was not advanced.
  const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", interest._id)).unique();
  if (flow && (["closed", "declined", "contact_shared"].includes(flow.flowStatus) || flow.contactSharedAt !== undefined || flow.recipientDecision === "declined" || flow.requesterFinalApproval === "declined" || flow.recipientFinalApproval === "declined")) return false;
  const people = await Promise.all([ctx.db.get(interest.fromRegistrationId), ctx.db.get(interest.toRegistrationId)]);
  if (!people[0] || !people[1] || people[0]._id === people[1]._id) return false;
  for (const person of [people[0], people[1]]) if (await hasBlockingMatch(ctx, person, match?._id)) return true;
  return false;
}
