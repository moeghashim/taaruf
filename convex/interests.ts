import { createWorkbenchReviewContext, workbenchReview } from "./workbenchReview";
import { assertCanonicalAction } from "./reciprocalConnection";
import { withCurrentAge } from "./birthdays";
import { paginationOptsValidator } from "convex/server";
import { requireAdmin, withoutCapabilities } from "./adminAuthorization";
import { assertNotArchived, assertMatchingParticipants } from "./interestRules";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import {
  activateInterestAndQueueCompetitors,
  createInterestWithRules,
} from "./interestRules";

const interestSource = v.union(
  v.literal("admin_entered"),
  v.literal("email"),
  v.literal("whatsapp"),
  v.literal("platform_submission")
);
const interestStatus = v.union(
  v.literal("new"),
  v.literal("queued"),
  v.literal("active"),
  v.literal("converted_to_match"),
  v.literal("deferred"),
  v.literal("withdrawn"),
  v.literal("declined"),
  v.literal("closed")
);
const interestAdminStatus = v.union(
  v.literal("pending"),
  v.literal("requested"),
  v.literal("declined"),
  v.literal("matched")
);

export const getAll = query({
  args: { adminSecret: v.optional(v.string()),},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    ctx = createWorkbenchReviewContext(ctx);
    const interests = await ctx.db.query("interests").collect();

    return withoutCapabilities(await Promise.all(
      interests.map(async (interest) => {
        const fromRegistration = await ctx.db.get(interest.fromRegistrationId);
        const toRegistration = await ctx.db.get(interest.toRegistrationId);
        const linkedMatch = interest.matchId ? await ctx.db.get(interest.matchId) : null;
        const match = linkedMatch?.testResetAt !== undefined ? null : linkedMatch;
        const event = interest.eventId ? await ctx.db.get(interest.eventId) : null;

        return {
          ...interest,
          workbenchReview: await workbenchReview(ctx, interest),
          fromRegistration: withoutCapabilities(await withCurrentAge(ctx, fromRegistration)),
          toRegistration: withoutCapabilities(await withCurrentAge(ctx, toRegistration)),
          match,
          event,
        };
      })
    ));
  },
});

export const create = mutation({
  args: {
    adminSecret: v.optional(v.string()),
    fromRegistrationId: v.id("registrations"),
    toRegistrationId: v.id("registrations"),
    eventId: v.id("events"),
    rank: v.optional(v.number()),
    source: interestSource,
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    if (args.source === "platform_submission") throw new Error("Use Submit Interest with a verified applicant session");
    const result = await createInterestWithRules(ctx, args);
    return result.interestId;
  },
});

export const updateAdminStatus = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
    adminStatus: interestAdminStatus,
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    if (args.adminStatus === "matched" && !interest.matchId) throw new Error("Participant final approvals must create the match first");
    if (args.adminStatus !== "declined") await assertMatchingParticipants(ctx, interest.fromRegistrationId, interest.toRegistrationId);
    await ctx.db.patch(args.id, {
      adminStatus: args.adminStatus,
      status: args.adminStatus === "declined" ? "declined" : interest.status,
      updatedAt: Date.now(),
    });

    return args.id;
  },
});

export const claimDeclineNotification = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    if (interest.status !== "declined" && interest.adminStatus !== "declined") {
      throw new Error("Interest must be declined before sending a close notification");
    }

    if (interest.declineNotificationSentAt) {
      return {
        claimed: false,
        alreadySent: true,
        interestId: args.id,
      };
    }

    const requester = await ctx.db.get(interest.fromRegistrationId);
    const target = await ctx.db.get(interest.toRegistrationId);
    if (!requester || !target) {
      throw new Error("Interest registration not found");
    }

    assertNotArchived(requester);
    assertNotArchived(target);
    if ([requester, target].some(person => person.lastRestoredArchivedAt !== undefined && interest.createdAt <= person.lastRestoredArchivedAt)) throw new Error("Historical archived workflow cannot send notifications");
    const targetNumber = target.publicApplicantNumber ?? null;

    await ctx.db.patch(args.id, {
      declineNotificationSentAt: Date.now(),
      declineNotificationError: undefined,
      updatedAt: Date.now(),
    });

    return {
      claimed: true,
      alreadySent: false,
      interestId: args.id,
      requesterEmail: requester.email,
      requesterName: requester.name,
      targetNumber,
    };
  },
});

export const recordDeclineNotificationFailure = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    await ctx.db.patch(args.id, {
      declineNotificationSentAt: undefined,
      declineNotificationError: args.error,
      updatedAt: Date.now(),
    });

    return args.id;
  },
});

export const updateNotes = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
    notes: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    await ctx.db.patch(args.id, {
      notes: args.notes.trim() || undefined,
      updatedAt: Date.now(),
    });

    return args.id;
  },
});

export const updateStatus = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
    status: interestStatus,
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    if (args.status === "closed") {
      // Administrative closure is not a participant decision, withdrawal, or refund.
      if (interest.matchId || interest.status === "converted_to_match") throw new Error("Use the official match operation to close a linked match");
      if (["declined", "withdrawn"].includes(interest.status)) throw new Error("Interest is no longer active");
      if (interest.status === "closed") return args.id; // Retry must not rewrite history.
      const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", interest._id)).unique();
      if (flow && ["closed", "declined"].includes(flow.flowStatus)) throw new Error("Interest flow is no longer active");
      if (interest.femaleWorkflow && ["declined", "revoked"].includes(interest.femaleWorkflow.state)) throw new Error("Interest workflow is no longer active");
      const now = Date.now();
      const reason = `Administrative closure (not a participant decision).${args.notes?.trim() ? ` Reason: ${args.notes.trim()}` : ""}`;
      // Legacy admin-entered interests may have no flow. Create only neutral
      // pending decisions so the existing event schema can retain an admin audit.
      const flowId = flow?._id ?? await ctx.db.insert("interestFlows", {
        interestId: interest._id, fromRegistrationId: interest.fromRegistrationId, toRegistrationId: interest.toRegistrationId,
        flowStatus: "closed", recipientDecision: "pending", requesterFinalApproval: "pending",
        recipientFinalApproval: "pending", photoDecision: "pending", closedReason: reason, createdAt: now, updatedAt: now,
      });
      if (flow) await ctx.db.patch(flowId, { flowStatus: "closed", closedReason: reason, updatedAt: now });
      await ctx.db.insert("interestFlowEvents", {
        interestFlowId: flowId, interestId: interest._id, actor: "admin",
        eventType: "admin_closed", message: reason, createdAt: now,
      });
      await ctx.db.patch(interest._id, {
        status: "closed", notes: args.notes ?? interest.notes, updatedAt: now,
        ...(interest.femaleWorkflow ? { femaleWorkflow: { ...interest.femaleWorkflow, state: "revoked" as const } } : {}),
      });
      return args.id;
    }

    if (!["closed", "declined", "withdrawn"].includes(args.status)) {
      if (["closed", "declined", "withdrawn"].includes(interest.status)) throw new Error("Interest is no longer active");
      if (interest.matchId) {
        const match = await ctx.db.get(interest.matchId);
        if (!match || ![match.maleRegistrationId, match.femaleRegistrationId].includes(interest.fromRegistrationId) || ![match.maleRegistrationId, match.femaleRegistrationId].includes(interest.toRegistrationId) || ["closed", "declined"].includes(match.status)) throw new Error("Match is not active");
      }
    }
    if (interest.femaleWorkflow) {
      if (interest.matchId || !["closed", "declined"].includes(args.status)) throw new Error("Use female website workflow");
      await ctx.db.patch(interest._id, { femaleWorkflow: { ...interest.femaleWorkflow, state: args.status === "declined" ? "declined" : "revoked" } });
      const flow = await ctx.db.query("interestFlows").withIndex("by_interestId", q => q.eq("interestId", interest._id)).unique();
      if (flow) await ctx.db.patch(flow._id, { flowStatus: args.status as "closed" | "declined", updatedAt: Date.now() });
    }
    if (args.status === "converted_to_match" && !interest.matchId) throw new Error("Participant final approvals must create the match first");
    if (!["closed", "declined", "withdrawn"].includes(args.status)) await assertMatchingParticipants(ctx, interest.fromRegistrationId, interest.toRegistrationId);
    await ctx.db.patch(args.id, {
      status: args.status,
      adminStatus: args.status === "declined" ? "declined" : interest.adminStatus,
      notes: args.notes ?? interest.notes,
      updatedAt: Date.now(),
    });

    return args.id;
  },
});

export const updateRank = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
    rank: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    await ctx.db.patch(args.id, {
      rank: args.rank,
      updatedAt: Date.now(),
    });

    return args.id;
  },
});

export const remove = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("interests"),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    if (interest.source === "platform_submission") throw new Error("Submitted interests must be retained for the event limit");
    if (interest.matchId) {
      throw new Error("Cannot delete an interest that is already linked to a match");
    }

    await ctx.db.delete(args.id);
    return args.id;
  },
});

export const progressFirst = mutation({
  args: { adminSecret: v.optional(v.string()),
    interestId: v.id("interests"),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    return await activateInterestAndQueueCompetitors(ctx, args.interestId);
  },
});

export const convertToMatch = mutation({
  args: { adminSecret: v.optional(v.string()),
    interestId: v.id("interests"),
    adminNotes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.interestId);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest || interest.testReset) {
      throw new Error("Interest not found");
    }

    if (interest.femaleWorkflow || (interest.source === "platform_submission" && interest.visibility === "internal_only")) throw new Error("Use female website workflow");
    throw new Error("Matches are created automatically after both participant final approvals");
  },
});

export const getByRegistration = query({
  args: { adminSecret: v.optional(v.string()),
    registrationId: v.id("registrations"),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const outbound = await ctx.db
      .query("interests")
      .withIndex("by_fromRegistrationId", (q) => q.eq("fromRegistrationId", args.registrationId))
      .collect();
    const inbound = await ctx.db
      .query("interests")
      .withIndex("by_toRegistrationId", (q) => q.eq("toRegistrationId", args.registrationId))
      .collect();

    const enrich = async (interest: (typeof outbound)[number]) => {
      const match = interest.matchId ? await ctx.db.get(interest.matchId) : null;
      return {
        ...interest,
        fromRegistration: withoutCapabilities(await withCurrentAge(ctx, await ctx.db.get(interest.fromRegistrationId))),
        toRegistration: withoutCapabilities(await withCurrentAge(ctx, await ctx.db.get(interest.toRegistrationId))),
        match: match?.testResetAt !== undefined ? null : match,
      };
    };

    return {
      outbound: await Promise.all(outbound.map(enrich)),
      inbound: await Promise.all(inbound.map(enrich)),
    };
  },
});

export const workbenchPage = query({
  args: { adminSecret: v.optional(v.string()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    ctx = createWorkbenchReviewContext(ctx);
    const result = await ctx.db.query("interests").paginate({ ...args.paginationOpts, numItems: Math.min(100, args.paginationOpts.numItems) });
    const interests = result.page;
    // Hydrate each distinct entity once per bounded page, not once per interest.
    const registrationIds = [...new Set(interests.flatMap(i => [i.fromRegistrationId, i.toRegistrationId]))];
    const registrations = new Map(await Promise.all(registrationIds.map(async id => [id, await withCurrentAge(ctx, await ctx.db.get(id))] as const)));
    const matchIds = [...new Set(interests.flatMap(i => i.matchId ? [i.matchId] : []))];
    const matches = new Map(await Promise.all(matchIds.map(async id => [id, await ctx.db.get(id)] as const)));
    const primaryIds = [...new Set([...matches.values()].flatMap(m => m?.interestId ? [m.interestId] : []))];
    const primaries = new Map(await Promise.all(primaryIds.map(async id => [id, await ctx.db.get(id)] as const)));
    const eventIds = [...new Set(interests.map(i => i.eventId))];
    const events = new Map(await Promise.all(eventIds.map(async id => [id, await ctx.db.get(id)] as const)));
    return { ...result, page: withoutCapabilities(await Promise.all(interests.map(async interest => ({
      ...interest,
      workbenchReview: await workbenchReview(ctx, interest),
      fromRegistration: registrations.get(interest.fromRegistrationId) ?? null,
      toRegistration: registrations.get(interest.toRegistrationId) ?? null,
      match: (() => {
        const match = interest.matchId ? matches.get(interest.matchId) : null;
        const primary = match?.interestId ? primaries.get(match.interestId) : null;
        return match && primary && !primary.testReset && primary.matchId === match._id && primary.eventId === interest.eventId ? match : null;
      })(),
      event: events.get(interest.eventId) ?? null,
    })))) };
  },
});

/** Lean legacy disclosure scan: no per-interest flow queries or capability fields. */
export const disclosureEvidencePage = query({
  args: { adminSecret: v.optional(v.string()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const result = await ctx.db.query("interestFlows").paginate({ ...args.paginationOpts, numItems: Math.min(500, args.paginationOpts.numItems) });
    return { ...result, page: result.page.filter(f => f.contactSharedAt !== undefined).map(f => ({
      interestId: f.interestId, fromRegistrationId: f.fromRegistrationId, toRegistrationId: f.toRegistrationId, contactSharedAt: f.contactSharedAt!,
    })) };
  },
});

/** Used by server routes to revalidate previously claimed notification work. */
export const assertNotificationEligible = mutation({
  args: { adminSecret: v.string(), id: v.id("interests") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const interest = await ctx.db.get(args.id);
    if (interest) await assertCanonicalAction(ctx, interest);
    if (!interest) throw new Error("Interest not found");
    await assertMatchingParticipants(ctx, interest.fromRegistrationId, interest.toRegistrationId);
    const participants = await Promise.all([ctx.db.get(interest.fromRegistrationId), ctx.db.get(interest.toRegistrationId)]);
    if (interest.status === "closed" || participants.some(person => person?.lastRestoredArchivedAt !== undefined && interest.createdAt <= person.lastRestoredArchivedAt)) throw new Error("Historical archived workflow cannot send notifications");
    return true;
  },
});
