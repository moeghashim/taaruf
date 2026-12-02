import { v } from "convex/values";
import { query, type MutationCtx } from "./_generated/server";
import type { Id, Doc } from "./_generated/dataModel";
import { requireAdmin } from "./adminAuthorization";

export const decisionNoteArgs = { decisionNote: v.optional(v.string()), decisionRequestId: v.optional(v.string()) };
type Input = { decisionNote?: string; decisionRequestId?: string };
export function validateDecisionNote(args: Input) {
  if (args.decisionNote !== undefined && args.decisionNote.length > 2000) throw new Error("Private note must be 2000 characters or fewer");
  if (args.decisionRequestId !== undefined && !/^[a-zA-Z0-9_-]{16,100}$/.test(args.decisionRequestId)) throw new Error("Invalid decision request");
  const note = args.decisionNote?.trim();
  if (!note) throw new Error("A private reason is required");
  return note;
}
/** Receipt replay checks only after session authentication; never returns note content. */
export async function decisionAlreadyRecorded(ctx: MutationCtx, args: Input, actorId: Id<"registrations">, action: string, target: {interestId?: Id<"interests">; matchId?: Id<"matches">}) {
 const note = validateDecisionNote(args);
 if (!args.decisionRequestId) return false;
 const row = await ctx.db.query("privateDecisionNotes").withIndex("by_actor_request", q => q.eq("authorRegistrationId", actorId).eq("requestId", args.decisionRequestId)).unique();
 if (!row) return false;
 if (row.action !== action || (target.interestId !== undefined && row.interestId !== target.interestId) || (target.matchId !== undefined && row.matchId !== target.matchId) || row.note !== note) throw new Error("Decision request already used");
 return true;
}
/** Called only inside the existing authorized action transaction. No public write API. */
export async function saveDecisionNote(ctx: MutationCtx, args: Input, actorId: Id<"registrations">, action: string, stage: string, target: { interest?: Doc<"interests">; match?: Doc<"matches"> }) {
  const note = validateDecisionNote(args);
  const interest = target.interest, match = target.match;
  const fromRegistrationId = interest?.fromRegistrationId ?? match?.maleRegistrationId;
  const toRegistrationId = interest?.toRegistrationId ?? match?.femaleRegistrationId;
  if (!fromRegistrationId || !toRegistrationId || ![fromRegistrationId, toRegistrationId].includes(actorId)) throw new Error("Unauthorized");
  if (args.decisionRequestId) {
    const old = await ctx.db.query("privateDecisionNotes").withIndex("by_actor_request", q => q.eq("authorRegistrationId", actorId).eq("requestId", args.decisionRequestId)).unique();
    if (old) {
      if (old.action !== action || old.interestId !== interest?._id || old.matchId !== (match?._id ?? interest?.matchId) || old.note !== note) throw new Error("Decision request already used");
      return;
    }
  }
  await ctx.db.insert("privateDecisionNotes", { authorRegistrationId: actorId, fromRegistrationId, toRegistrationId, interestId: interest?._id, matchId: match?._id ?? interest?.matchId, action, stage, note, requestId: args.decisionRequestId, createdAt: Date.now() });
}
export const forSelection = query({ args: { adminSecret: v.optional(v.string()), interestId: v.optional(v.id("interests")), matchId: v.optional(v.id("matches")) }, handler: async (ctx, args) => {
  requireAdmin(args.adminSecret);
  const interest = args.interestId ? await ctx.db.get(args.interestId) : null;
  const matchId = args.matchId ?? interest?.matchId;
  const rows = matchId ? await ctx.db.query("privateDecisionNotes").withIndex("by_match", q => q.eq("matchId", matchId)).collect() : [];
  const ids = new Set<Id<"interests">>();
  if (interest) ids.add(interest.canonicalInterestId ?? interest._id);
  if (matchId) for (const row of await ctx.db.query("interests").withIndex("by_matchId", q => q.eq("matchId", matchId)).collect()) ids.add(row.canonicalInterestId ?? row._id);
  for (const id of [...ids]) for (const alias of await ctx.db.query("interests").withIndex("by_canonicalInterestId", q => q.eq("canonicalInterestId", id)).collect()) ids.add(alias._id);
  for (const id of ids) rows.push(...await ctx.db.query("privateDecisionNotes").withIndex("by_interest", q => q.eq("interestId", id)).collect());
  const unique = [...new Map(rows.map(row => [row._id, row])).values()].filter(row => row.note).sort((a,b) => b.createdAt-a.createdAt);
  return await Promise.all(unique.map(async row => ({ id: row._id, authorRegistrationId: row.authorRegistrationId, authorName: (await ctx.db.get(row.authorRegistrationId))?.name ?? "Deleted applicant", action: row.action, stage: row.stage, createdAt: row.createdAt, note: row.note })));
}});
