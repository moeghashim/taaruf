import { mutation as controllerMutation } from "./_generated/server";
import { beginJob, executeJob, cancelJob, startRunner, pauseRunner, reconcileJob } from "./deletionExecutor";
import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { mutation, query } from "./guardedServer";
import { requireAdmin } from "./adminAuthorization";
import { permanentDeletionReleaseBlockers } from "./permanentDeletionReleaseGate";

// This is an identity/confirmation preview, NOT a complete safety inventory.
// The write-fenced resumable manifest performs complete dependency validation.
export const preview = query({
  args: { adminSecret: v.string(), id: v.id("registrations") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const person = await ctx.db.get(args.id);
    if (!person) throw new Error("Profile missing; historical erasure requires verified provenance");
    const blockers = [...permanentDeletionReleaseBlockers()];
    if (person.securityRetiredAt !== undefined || person.mergedIntoRegistrationId) blockers.push("Security-retired or merged identity requires reconciliation");
    if (person.stripeSessionId) blockers.push("Checkout/provider deduplication requires reconciliation");
    return { confirmation: "DELETE " + (person.publicApplicantNumber ?? "UNKNOWN"), blockers,
      applicantNumber: person.publicApplicantNumber ?? null, feeStatus: "unknown" as const,
      photos: person.imageStorageIds?.length ?? 0 };
  },
});
// Retain the wire signature for old clients, but never execute the atomic path,
// even when the release gate is opened. There is no preview fingerprint authority.
export const erase = mutation({
  args: { adminSecret: v.string(), id: v.id("registrations"), fingerprint: v.string(), confirmation: v.string() },
  handler: async (_ctx, args) => {
    requireAdmin(args.adminSecret);
    throw new Error("Atomic deletion is permanently disabled; use the resumable deletion workflow");
  },
});
// Compatibility for old clients: fail explicitly rather than silently truncate.
export const register = query({
  args: { adminSecret: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const rows = await ctx.db.query("deletedApplicants").take(501);
    if (rows.length > 500) throw new Error("Deleted register requires pagination; use registerPage");
    return rows.map(row => ({ applicantNumber: row.applicantNumber ?? null, feeStatus: row.feeStatus }));
  },
});
export const registerPage = query({
  args: { adminSecret: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const result = await ctx.db.query("deletedApplicants").paginate({
      ...args.paginationOpts, numItems: Math.max(1, Math.min(100, args.paginationOpts.numItems)),
      maximumBytesRead: 256000,
    });
    // Only opaque continuation metadata and the two approved ledger fields.
    return { page: result.page.map(row => ({ applicantNumber: row.applicantNumber ?? null, feeStatus: row.feeStatus })),
      isDone: result.isDone, continueCursor: result.continueCursor };
  },
});
// Recover the operational job after a lost begin response or browser history.
// No applicant ID, aliases, manifest, or copied identity is exposed.
export const currentJob = query({
  args: { adminSecret: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const lock = await ctx.db.query("deletionMaintenance").withIndex("by_key", q => q.eq("key", "global")).unique();
    if (!lock?.activeJobId) return null;
    const jobId = ctx.db.normalizeId("deletionJobs", lock.activeJobId);
    if (!jobId) throw new Error("Invalid deletion maintenance job; reconciliation required");
    return { jobId };
  },
});

// Only these admin controller mutations bypass the ordinary writer fence.
// Each delegates to the executor, which owns and verifies the exclusive lock.
export const begin = controllerMutation({args:{adminSecret:v.string(),id:v.id("registrations"),confirmation:v.string()},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return beginJob(ctx,args);}});
export const status = query({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);const job=await ctx.db.get(args.jobId);if(!job)throw new Error("Unknown deletion job");return {jobId:job._id,phase:job.phase,scanned:job.scanned,applied:job.applied,blocker:job.blocker??null,fingerprint:job.phase==="ready"?job.fingerprint:null,confirmation:job.confirmation,runnerState:job.runnerState??"idle",runnerEpoch:job.runnerEpoch??0,runnerSteps:job.runnerSteps??0,runnerDeadlineAt:job.runnerDeadlineAt??null,runnerNextAt:job.runnerNextAt??null,runnerError:job.runnerError??null,retryCount:job.retryCount??0,canReconcile:job.phase==="blocked"||job.runnerState==="blocked",canCancel:job.applied===0&&!job.destructiveStarted&&["keys","dependencies","scan","ready","blocked"].includes(job.phase)};}});
export const resume = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return startRunner(ctx,args);}});
export const execute = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs"),fingerprint:v.string(),confirmation:v.string()},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);const job=await ctx.db.get(args.jobId);if(!job||job.confirmation!==args.confirmation)throw new Error("Incorrect confirmation");return executeJob(ctx,args);}});
export const cancel = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return cancelJob(ctx,args);}});

export const start = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return startRunner(ctx,args);}});

export const retry = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return startRunner(ctx,args);}});

export const pause = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return pauseRunner(ctx,args);}});

export const reconcile = controllerMutation({args:{adminSecret:v.string(),jobId:v.id("deletionJobs")},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return reconcileJob(ctx,args);}});
