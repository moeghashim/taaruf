import { v } from "convex/values";
import { hash } from "fast-sha256";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id, TableNames } from "./_generated/dataModel";
import { requireAdmin } from "./adminAuthorization";
import schema from "./schema";
import { planRelationshipDeletion, type RelationshipInventory } from "./deletionRelationships";
import { hasOutboundSendReservation } from "./outboundSendReservations";
import { permanentDeletionReleaseBlockers } from "./permanentDeletionReleaseGate";

// Every schema table needs explicit erasure review. Unknown tables fail closed.
const reviewedTables = new Set("adminApplicantLabels adminNameChangeAudits profileContentCopyAudits registrationMergeAudits interestReopenAudits deliveryCancellationAudits registrationBirthdays profileRejectionNotices approvalWelcomeNotices photoUploads checkoutLinks receiptDeliveries suggestionOptins suggestionInvitations suggestionDeliveries registrations retiredDeliveryResults contactReleaseEmails femaleWorkflowDeliveries interestLookups eventInterestWithdrawals interests events eventAttendees eventRegistrations eventWaitlistEntries eventRegistrationEmails adminEmailChangeAudits adminPairRemovalAudits pairTestResetAudits matchmakerNotifications matches profileShares applicantLoginTokens applicantSessions interestFlows interestFlowEvents settings deletedApplicants outboundSendReservations".split(" "));
const ownedTables = new Set<string>(["registrationBirthdays", "applicantLoginTokens", "applicantSessions", "adminApplicantLabels", "adminNameChangeAudits", "adminEmailChangeAudits", "interestLookups", "eventInterestWithdrawals", "photoUploads"]);
const digest = (value: unknown) => Array.from(hash(new TextEncoder().encode(JSON.stringify(value)))).map(x => x.toString(16).padStart(2, "0")).join("");

async function plan(ctx: QueryCtx, id: Id<"registrations">) {
  const person = await ctx.db.get(id);
  if (!person) throw new Error("Profile missing; historical erasure requires verified provenance");
  const blockers = new Set<string>();
  if (await hasOutboundSendReservation(ctx, id)) blockers.add("Outbound send reservation requires reconciliation");
  const deletes: Id<TableNames>[] = [];
  const snapshot: unknown[] = [];
  const photos = new Set(person.imageStorageIds ?? []);
  // Existing amountPaid/paymentStatus can reflect event payments, not the
  // specific $10 application fee, and cannot establish subsequent refunds.
  const feeStatus = "unknown" as const;
  // There is no durable reservation on legacy login/profile-link send routes.
  // Production execution stays disabled until every sender is fenced. The
  // synthetic harness exercises the transaction only; it is not deployment proof.
  for (const blocker of permanentDeletionReleaseBlockers()) blockers.add(blocker);
  if (person.securityRetiredAt !== undefined || person.mergedIntoRegistrationId) blockers.add("Security-retired or merged identity requires reconciliation");
  if (person.stripeSessionId) blockers.add("Checkout/provider deduplication requires reconciliation");
  const emailAudits = await ctx.db.query("adminEmailChangeAudits").withIndex("by_registrationId", q => q.eq("registrationId", id)).take(501);
  if (emailAudits.length > 500) blockers.add("Historical alias inventory exceeds bounds");
  const aliases = [person.email, ...emailAudits.flatMap(row => [row.oldEmail, row.newEmail])].map(value => value.trim().toLowerCase()).filter(Boolean);
  const relationshipTables = new Set(["interests", "matches", "profileShares", "interestFlows", "interestFlowEvents"]);
  let total = 0;
  for (const name of Object.keys(schema.tables) as TableNames[]) {
    if (!reviewedTables.has(name)) { blockers.add("Unreviewed schema table"); continue; }
    const rows = await ctx.db.query(name).take(501);
    total += rows.length;
    if (rows.length > 500 || total > 4000) { blockers.add("Complete inventory exceeds safe transaction bounds"); break; }
    snapshot.push([name, rows]);
    for (const row of rows) {
      if (row._id === id || name === "deletedApplicants") continue;
      const raw = JSON.stringify(row);
      const direct = "registrationId" in row && row.registrationId === id;
      if (name === "photoUploads" && direct && "storageId" in row) photos.add(row.storageId as Id<"_storage">);
      if (ownedTables.has(name) && direct) { deletes.push(row._id); continue; }
      if (name === "registrations" && "interestSubmissionNumbers" in row && person.publicApplicantNumber !== undefined && row.interestSubmissionNumbers?.includes(person.publicApplicantNumber)) blockers.add("Numeric interest reference requires reconciliation");
      if (relationshipTables.has(name)) {
        // Unrelated relationships can still contain a copied identity in free text.
        const allowedParticipantKeys = new Set(["fromRegistrationId", "toRegistrationId", "maleRegistrationId", "femaleRegistrationId", "ownerRegistrationId", "recipientRegistrationId"]);
        const residual = JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => !allowedParticipantKeys.has(key))));
        if (residual.includes(id) || aliases.some(alias => raw.toLowerCase().includes(alias))) blockers.add(name + ": copied or secondary identity requires reconciliation");
        continue; // Typed complete-snapshot planner below.
      }
      // Mixed snapshots and send families are never guessed/redacted.
      if (raw.includes(id) || aliases.some(alias => raw.toLowerCase().includes(alias))) blockers.add(name + ": linked/shared data requires reconciliation");
    }
  }
  for (const [, rows] of snapshot as [string, Record<string, unknown>[]][]) {
    for (const row of rows) {
      if (row._id === id || deletes.includes(row._id as Id<TableNames>)) continue;
      if ([...photos].some(photo => JSON.stringify(row).includes(photo))) blockers.add("Shared or historical photo ownership requires reconciliation");
    }
  }
  const inventory = Object.fromEntries([...relationshipTables].map(name => [name, (snapshot as [string, unknown[]][]).find(([table]) => table === name)?.[1] ?? []])) as unknown as RelationshipInventory;
  const relationships = planRelationshipDeletion(id, inventory, Date.now());
  for (const blocker of relationships.blockers) blockers.add(blocker);
  // Any indirect send/audit dependency must block as well, even if it carries
  // no applicant ID/email. Never close a relationship under an in-flight send.
  const dependencyIds = [...relationships.affectedInterestIds, ...relationships.affectedMatchIds];
  for (const [name, rows] of snapshot as [string, Record<string, unknown>[]][]) {
    if (relationshipTables.has(name) || name === "registrations") continue;
    if (rows.some(row => dependencyIds.some(key => JSON.stringify(row).includes(key)))) blockers.add(name + ": relationship dependency requires reconciliation");
  }
  // Linked sends and events still block. No capacity promotion,
  // notifications, or counterpart data changes are performed.
  return { person, deletes, relationships, photos: [...photos], blockers: [...blockers].sort(), feeStatus,
    fingerprint: digest(snapshot), confirmation: "DELETE " + (person.publicApplicantNumber ?? "UNKNOWN") };
}
export const preview = query({
  args: { adminSecret: v.string(), id: v.id("registrations") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const p = await plan(ctx, args.id);
    return { fingerprint: p.fingerprint, confirmation: p.confirmation, blockers: p.blockers,
      applicantNumber: p.person.publicApplicantNumber ?? null, feeStatus: p.feeStatus, photos: p.photos.length };
  },
});
export const erase = mutation({
  args: { adminSecret: v.string(), id: v.id("registrations"), fingerprint: v.string(), confirmation: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const prior = await ctx.db.query("deletedApplicants").withIndex("by_registrationId", q => q.eq("registrationId", args.id)).unique();
    if (prior) {
      if (prior.fingerprint !== args.fingerprint || prior.confirmation !== args.confirmation) throw new Error("Deletion request mismatch");
      return null;
    }
    const p = await plan(ctx, args.id);
    if (p.blockers.length) throw new Error("Deletion blocked; reconcile dependencies first");
    if (p.fingerprint !== args.fingerprint || p.confirmation !== args.confirmation) throw new Error("Preview changed or confirmation incorrect");
    for (const [key, number] of [["publicApplicantNumberHighWaterMark", p.person.publicApplicantNumber], ["applicantNumberHighWaterMark", p.person.applicantNumber]] as const) {
      if (number === undefined) continue;
      const hwm = await ctx.db.query("settings").withIndex("by_key", q => q.eq("key", key)).unique();
      if (!Number.isSafeInteger(number) || number < 1 || !hwm || !/^[0-9]+$/.test(hwm.value) || !Number.isSafeInteger(Number(hwm.value)) || Number(hwm.value) < number) throw new Error("Applicant number retirement watermark requires reconciliation");
    }
    for (const patch of p.relationships.patches) await ctx.db.patch(patch.id, patch.fields);
    for (const row of p.relationships.deletes) await ctx.db.delete(row.id);
    for (const photo of p.photos) await ctx.storage.delete(photo);
    for (const row of p.deletes) await ctx.db.delete(row);
    await ctx.db.insert("deletedApplicants", { registrationId: args.id, applicantNumber: p.person.publicApplicantNumber, feeStatus: p.feeStatus, fingerprint: p.fingerprint, confirmation: p.confirmation });
    await ctx.db.delete(args.id);
    return null;
  },
});
export const register = query({
  args: { adminSecret: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const rows = await ctx.db.query("deletedApplicants").take(501);
    if (rows.length > 500) throw new Error("Deleted register requires pagination");
    return rows.map(row => ({ applicantNumber: row.applicantNumber ?? null, feeStatus: row.feeStatus }));
  },
});
