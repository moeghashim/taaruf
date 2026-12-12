import { assertMatchInterest, linkedFlows } from "./contactGate";
import { isManualMatchDraft } from "../src/lib/manual-match-draft";
import { hasBlockingMatch } from "./matchAvailability";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
type Ctx = MutationCtx | QueryCtx;
export async function commitment(ctx: Ctx, id: Id<"registrations">) {
  const person = await ctx.db.get(id);
  if (!person || person.archivedAt !== undefined) return null;
  if (person?.finalCommitmentInterestId) {
    const row = await ctx.db.get(person.finalCommitmentInterestId);
    if (row && (row.fromRegistrationId === id || row.toRegistrationId === id) && row.adminRemovedAt === undefined && !["revoked", "declined"].includes(row.femaleWorkflow?.state ?? "") && !row.testReset && !["closed", "declined", "withdrawn"].includes(row.status)) {
      const match = row.matchId ? await ctx.db.get(row.matchId) : null;
      if (!match || !["closed", "declined"].includes(match.status)) return { interestId: row._id, matchId: row.matchId };
    }
  }
  if (person?.finalCommitmentMatchId) {
    const match = await ctx.db.get(person.finalCommitmentMatchId);
    if (match && [match.maleRegistrationId, match.femaleRegistrationId].includes(id) && !match.testResetAt && !["closed", "declined"].includes(match.status) && match.matchmakerWithdrawnAt === undefined) return { matchId: match._id, interestId: match.interestId };
  }
  return null;
}
export async function hasCurrentFinalConsent(ctx: Ctx, row: Doc<"interests">, flow: Doc<"interestFlows"> | null, actor: Id<"registrations">) {
  if (!flow || flow.interestId !== row._id || flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId || ![row.fromRegistrationId, row.toRegistrationId].includes(actor)) return false;
  const requester = actor === row.fromRegistrationId;
  const approval = requester ? flow.requesterFinalApproval : flow.recipientFinalApproval;
  const at = requester ? flow.requesterExplicitFinalAt : flow.recipientExplicitFinalAt;
  if (approval !== "approved" || at === undefined) return false;
  const person = await ctx.db.get(actor);
  return person?.finalCommitmentAt === at && (await commitment(ctx, actor))?.interestId === (row.canonicalInterestId ?? row._id);
}
async function ownsConnectionCommitment(ctx: Ctx, row: Doc<"interests">, flow: Doc<"interestFlows"> | null, actor: Id<"registrations">) {
  if (!flow || flow.interestId !== row._id || flow.fromRegistrationId !== row.fromRegistrationId || flow.toRegistrationId !== row.toRegistrationId || ![row.fromRegistrationId, row.toRegistrationId].includes(actor) || row.testReset || row.adminRemovedAt !== undefined || ["closed", "declined", "withdrawn"].includes(row.status)) return false;
  if (!row.matchId) return hasCurrentFinalConsent(ctx, row, flow, actor);
  try {
    const flows = await linkedFlows(ctx, row);
    const own = await commitment(ctx, actor);
    if (!own?.interestId || own.matchId !== row.matchId) return false;
    const source = await ctx.db.get(own.interestId);
    const sourceFlow = flows.find(item => item.interestId === source?._id);
    if (!source || source.matchId !== row.matchId || source.adminRemovedAt !== undefined || ["declined", "revoked"].includes(source.femaleWorkflow?.state ?? "")) return false;
    return hasCurrentFinalConsent(ctx, source, sourceFlow ?? null, actor);
  } catch { return false; }
}
export async function hasConnectionFinalConsent(ctx: Ctx, row: Doc<"interests">, flow: Doc<"interestFlows"> | null, actor: Id<"registrations">) {
  if (await holdStatus(ctx, row)) return false;
  const own = await commitment(ctx, actor);
  if (own?.interestId && (await ctx.db.get(own.interestId))?.finalHoldAt !== undefined) return false;
  return ownsConnectionCommitment(ctx, row, flow, actor);
}
export async function hasCurrentMatchConsent(ctx: Ctx, row: Doc<"matches">, actor: Id<"registrations">) {
  if (![row.maleRegistrationId, row.femaleRegistrationId].includes(actor)) return false;
  const at = actor === row.maleRegistrationId ? row.maleMatchmakerApprovalAt : row.femaleMatchmakerApprovalAt;
  return at !== undefined && (await ctx.db.get(actor))?.finalCommitmentAt === at && (await commitment(ctx, actor))?.matchId === row._id;
}
export async function hasConnectionCommitment(ctx: Ctx, row: Doc<"interests">) {
  for (const id of [row.fromRegistrationId, row.toRegistrationId]) {
    const own = await commitment(ctx, id);
    if (own && (own.interestId === (row.canonicalInterestId ?? row._id) || (row.matchId !== undefined && own.matchId === row.matchId))) return true;
  }
  return false;
}
export async function conflictingCommitment(ctx: Ctx, ids: Id<"registrations">[], interestId?: Id<"interests">, matchId?: Id<"matches">) {
  for (const id of ids) {
    const own = await commitment(ctx, id);
    if (own && !(interestId && own.interestId === interestId) && !(matchId && own.matchId === matchId)) return true;
  }
  return false;
}
export async function holdStatus(ctx: Ctx, row: Doc<"interests">): Promise<"held" | "reopen_available" | null> {
  if (row.testReset || ["closed", "declined", "withdrawn"].includes(row.status)) return null;
  if (await conflictingCommitment(ctx, [row.fromRegistrationId, row.toRegistrationId], row.canonicalInterestId ?? row._id, row.matchId)) return "held";
  if (row.finalHoldAt !== undefined) {
    for (const id of [row.fromRegistrationId, row.toRegistrationId]) {
      const p = await ctx.db.get(id);
      if (!p || p.status !== "approved" || p.archivedAt !== undefined || await commitment(ctx, id) || await hasBlockingMatch(ctx, p, row.matchId)) return "held";
    }
    return "reopen_available";
  }
  return null;
}
export async function assertConnectionAvailable(ctx: Ctx, row: Doc<"interests">) {
  if (await holdStatus(ctx, row)) throw new Error("Connection is on hold");
}
export async function commitmentProjection(ctx: Ctx, row: Doc<"interests">, viewer: Id<"registrations">) {
  const hold = await holdStatus(ctx, row);
  const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", row._id)).unique();
  return { holdStatus: hold, canCloseCommitment: await ownsConnectionCommitment(ctx, row, flow, viewer) };
}
/** The registration read/write serializes competing final actions. Only this own
 * explicit action reserves; propagated/legacy consent flags never do. */
export async function reserve(ctx: MutationCtx, actor: Id<"registrations">, target: { interest?: Doc<"interests">; match?: Doc<"matches"> }, acknowledged?: boolean) {
  const row = target.interest;
  const match = target.match ?? (row?.matchId ? await ctx.db.get(row.matchId) : null);
  if (row?.matchId && !match) throw new Error("Linked match missing");
  if (acknowledged !== true) throw new Error("Final confirmation acknowledgement required");
  const ids = row ? [row.fromRegistrationId, row.toRegistrationId] : [match!.maleRegistrationId, match!.femaleRegistrationId];
  if (!ids.includes(actor)) throw new Error("Unauthorized");
  const selectedInterestIds = new Set<Id<"interests">>(row ? [row._id] : []);
  if (match?.interestId) {
    const primary = await ctx.db.get(match.interestId);
    if (!primary) throw new Error("Linked interest missing");
    assertMatchInterest(match, primary);
    if (row) assertMatchInterest(match, row);
    for (const flow of await linkedFlows(ctx, primary)) selectedInterestIds.add(flow.interestId);
  } else if (row && match) throw new Error("Linked interest missing");
  for (const id of ids) {
    const person = await ctx.db.get(id);
    if (!person || person.status !== "approved" || person.archivedAt !== undefined) throw new Error("Both applicants must be approved");
    if (await hasBlockingMatch(ctx, person, match?._id)) throw new Error("Applicant already has an active match");
  }
  if (row) await assertConnectionAvailable(ctx, row);
  if (match && await matchHoldStatus(ctx, match)) throw new Error("Connection is on hold");
  if (await conflictingCommitment(ctx, ids, row?._id, match?._id)) throw new Error("Connection is on hold");
  const now = Date.now();
  await ctx.db.patch(actor, { finalCommitmentInterestId: row?._id, finalCommitmentMatchId: match?._id, finalCommitmentAt: now });
  const shares = [...await ctx.db.query("profileShares").withIndex("by_ownerRegistrationId", q => q.eq("ownerRegistrationId", actor)).take(1001), ...await ctx.db.query("profileShares").withIndex("by_recipientRegistrationId", q => q.eq("recipientRegistrationId", actor)).take(1001)];
  if (shares.length > 1000) throw new Error("Share history requires support review");
  for (const share of shares) {
    const sameParticipants = share.ownerRegistrationId !== share.recipientRegistrationId && ids.includes(share.ownerRegistrationId) && ids.includes(share.recipientRegistrationId);
    const selectedInterest = share.interestId !== undefined && selectedInterestIds.has(share.interestId) && (share.matchId === undefined || share.matchId === match?._id);
    const selectedMatch = match !== null && match !== undefined && share.matchId === match._id && (share.interestId === undefined || selectedInterestIds.has(share.interestId));
    if (share.revokedAt !== undefined || (sameParticipants && (selectedInterest || selectedMatch))) continue;
    await ctx.db.patch(share._id, { revokedAt: now, updatedAt: now });
  }
  const matches = [...await ctx.db.query("matches").withIndex("by_maleRegistrationId", q => q.eq("maleRegistrationId", actor)).take(1001), ...await ctx.db.query("matches").withIndex("by_femaleRegistrationId", q => q.eq("femaleRegistrationId", actor)).take(1001)];
  if (matches.length > 1000) throw new Error("Connection history requires support review");
  for (const other of matches) {
    if (isManualMatchDraft(other) || other._id === match?._id || other.testResetAt !== undefined || ["closed", "declined"].includes(other.status)) continue;
    await ctx.db.patch(other._id, { finalHoldAt: other.finalHoldAt ?? Date.now() });
  }
  // Durable holds do not change statuses, quotas, slots, initial decisions or history.
  const others = [...await ctx.db.query("interests").withIndex("by_fromRegistrationId", q => q.eq("fromRegistrationId", actor)).take(1001), ...await ctx.db.query("interests").withIndex("by_toRegistrationId", q => q.eq("toRegistrationId", actor)).take(1001)];
  if (others.length > 1000) throw new Error("Connection history requires support review");
  for (const other of others) {
    if (selectedInterestIds.has(other.canonicalInterestId ?? other._id) || other.testReset || ["revoked", "declined"].includes(other.femaleWorkflow?.state ?? "") || ["closed", "declined", "withdrawn"].includes(other.status)) continue;
    await ctx.db.patch(other._id, { finalHoldAt: other.finalHoldAt ?? Date.now() });
  }
  return now;
}

export async function matchHoldStatus(ctx: Ctx, row: Doc<"matches">): Promise<"held" | "reopen_available" | null> {
 if (row.testResetAt !== undefined || ["closed", "declined"].includes(row.status) || row.matchmakerWithdrawnAt !== undefined) return null;
 if (await conflictingCommitment(ctx, [row.maleRegistrationId, row.femaleRegistrationId], row.interestId, row._id)) return "held";
 if (row.finalHoldAt !== undefined) {
  for (const id of [row.maleRegistrationId, row.femaleRegistrationId]) {
   const p = await ctx.db.get(id);
   if (!p || p.status !== "approved" || p.archivedAt !== undefined || await commitment(ctx, id) || await hasBlockingMatch(ctx, p, row._id)) return "held";
  }
  return "reopen_available";
 }
 return null;
}
