import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { assertMatchInterest } from "./contactGate";

/** Presentation only: never use for quotas, availability, actions or consent. */
export async function workbenchProgress(ctx: QueryCtx, source: Doc<"interests">): Promise<string> {
  const terminal = (i: Doc<"interests">) => i.testReset || i.adminRemovedAt !== undefined || ["closed", "declined", "withdrawn"].includes(i.status) || i.adminStatus === "declined" || ["declined", "revoked"].includes(i.femaleWorkflow?.state ?? "");
  if (terminal(source)) return ["declined", "withdrawn"].includes(source.status) ? source.status : "closed";
  let row = source;
  if (row.canonicalInterestId) {
    const canonical = await ctx.db.get(row.canonicalInterestId);
    if (!canonical || canonical.canonicalInterestId || canonical.eventId !== row.eventId || canonical.fromRegistrationId !== row.toRegistrationId || canonical.toRegistrationId !== row.fromRegistrationId) return "review_needed";
    row = canonical;
    if (terminal(row)) return "closed";
  }
  if (row.matchId) {
    const match = await ctx.db.get(row.matchId);
    if (!match) return "review_needed";
    try { assertMatchInterest(match, row); } catch { return "review_needed"; }
    if (match.testResetAt !== undefined || ["closed", "declined"].includes(match.status)) return "closed";
    if (match.contactGate === "contacts_released" || match.status === "contact_shared" || match.adminReleasedAt !== undefined) return "contacts_released";
    if (match.status === "paused") return "paused";
  }
  const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", row._id)).unique();
  if (!flow || flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId || row.fromRegistrationId === row.toRegistrationId) return "review_needed";
  if (["closed", "declined"].includes(flow.flowStatus) || flow.recipientDecision === "declined" || flow.requesterFinalApproval === "declined" || flow.recipientFinalApproval === "declined") return "closed";
  if (flow.flowStatus === "contact_shared" || flow.contactSharedAt !== undefined) return "contacts_released";
  // Initial acceptance proves progress, NOT final approval or disclosure permission.
  if (flow.recipientDecision === "accepted") return "active";
  if (flow.recipientDecision === "kept_open" || flow.flowStatus === "kept_open") return "deferred";
  if (["private_documented", "awaiting_inbound_response"].includes(flow.flowStatus)) return "new";
  return "review_needed";
}
