import { requireLegacyPublicEvent, exposeLegacyNamedSend, armSensitiveSend, settleSensitiveSend, requireAudienceSendExclusion, canAccessEvent, requireEventAccess, eventSessionApplicant, applicantEventDto, validateAudience, nextEventNumber, ensureEventNumber, eventReference } from "./eventAccess";
import { isCurrentEnrollment, enrollmentRegistrationId, requireCurrentEnrollment, enrollmentForEvent, enrollmentsForRegistration } from "./eventEnrollmentIdentity";
import { withCurrentAge } from "./birthdays";
import { canReceiveEventMessages, requireEventMessagingEligibility } from "./eventMessagingEligibility";
import { paginationOptsValidator } from "convex/server";
import { sessionAllowed } from "./capabilitySecurity";
import { requireAdmin, withoutCapabilities } from "./adminAuthorization";
import { requireEventAdmin, confirmationExpired, reservesCapacity, countCapacityUsed, registrationStatusForCapacity, promoteWaitlist } from "./eventCapacity";
import { internalMutation, mutation, query } from "./_generated/server";
import { assertNotArchived } from "./archiveRules";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  DEFAULT_EVENT_CAPACITY,
  DEFAULT_EVENT_SERIES,
  deriveEligibilityStatus,
  getEventByCode,
  interestSubmissionClosesAt,
  findEligibleInterestSubmissionEvent,
  activeInterestEvent,
  MANUAL_ADMIN_EVENT_CODE,
} from "./eventRules";

const eventStatus = v.union(
  v.literal("draft"),
  v.literal("scheduled"),
  v.literal("completed"),
  v.literal("cancelled")
);
const eventRegistrationStatus = v.union(
  v.literal("waitlisted"),
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
  v.literal("withdrawn")
);
const eventConfirmationStatus = v.union(
  v.literal("confirmed"),
  v.literal("not_confirmed"),
  v.literal("cancelled")
);
const eventAttendanceStatus = v.union(
  v.literal("not_checked_in"),
  v.literal("attended"),
  v.literal("no_show")
);
const eventRegistrationEmailKind = v.union(
  v.literal("approved"),
  v.literal("waitlisted"),
  v.literal("confirmation_request"),
  v.literal("cancelled"),
  v.literal("reminder")
);
const carryoverSourceStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("waitlisted")
);

type ReadCtx = QueryCtx | MutationCtx;
type EventRegistration = Doc<"eventRegistrations">;
type ConfirmationStatus = "confirmed" | "not_confirmed" | "cancelled";

// Withdrawal releases only the caller's reservation. Profile restrictions must not
// trap an existing reservation or disclose event logistics.
function canWithdrawRegistration(row: EventRegistration, event: Doc<"events"> | null, now: number) {
  return Boolean(isCurrentEnrollment(row) && event && event.status === "scheduled" && event.startsAt > now &&
    row.attendanceStatus === "not_checked_in" &&
    ["pending", "approved", "waitlisted"].includes(row.registrationStatus));
}

function assertValidEventTimes(startsAt: number, endsAt: number) {
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
    throw new Error("Event end time must be after start time");
  }
}

function assertCapacity(capacity: number, label: string) {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error(`${label} capacity must be a positive integer`);
  }
}

async function getRegistrationForSession(ctx: ReadCtx, sessionHash: string) {
  const session = await ctx.db
    .query("applicantSessions")
    .withIndex("by_sessionHash", (q) => q.eq("sessionHash", sessionHash))
    .unique();

  if (!session || !(await sessionAllowed(ctx, session))) {
    throw new Error("Unauthorized");
  }

  const registration = await ctx.db.get(session.registrationId);
  if (!registration) {
    throw new Error("Unauthorized");
  }

  return registration;
}

function requireCompletedProfile(registration: Doc<"registrations">) {
  if (registration.profileCompletionStatus !== "completed") {
    throw new Error("Complete your profile before registering for an event");
  }
}

function confirmationStatusForRow(row: EventRegistration): ConfirmationStatus {
  return row.confirmationStatus;
}

async function serializeEventRegistration(ctx: ReadCtx, row: EventRegistration) {
  const [event, registration] = await Promise.all([
    ctx.db.get(row.eventId),
    ctx.db.get(enrollmentRegistrationId(row)),
  ]);
  return withoutCapabilities({ ...row, confirmationStatus: confirmationStatusForRow(row), event, registration: await withCurrentAge(ctx, registration) });
}

async function serializeEventWaitlistEntry(ctx: ReadCtx, row: Doc<"eventWaitlistEntries">) {
  const [event, registration, sourceEvent] = await Promise.all([
    ctx.db.get(row.eventId),
    ctx.db.get(row.registrationId),
    row.sourceEventId ? ctx.db.get(row.sourceEventId) : Promise.resolve(null),
  ]);
  return withoutCapabilities({ ...row, event, registration: await withCurrentAge(ctx, registration), sourceEvent });
}


async function carryOverRegistrationsFromEvent(
  ctx: MutationCtx,
  args: {
    sourceEventId: Id<"events">;
    targetEvent: Doc<"events">;
    sourceStatuses: Array<"pending" | "approved" | "waitlisted">;
    overrideCapacity?: boolean;
  }
) {
  if (args.sourceEventId === args.targetEvent._id) {
    throw new Error("Choose a different source event");
  }

  const sourceEvent = await ctx.db.get(args.sourceEventId);
  if (!sourceEvent) throw new Error("Source event not found");

  let copied = 0;
  let alreadyExists = 0;
  const skippedCapacity = 0;
  let skippedMissingRegistration = 0;
  const seenSourceRegistrationIds = new Set<string>();

  async function copyRegistration(registrationId: Id<"registrations">, waitlistCarryoverFromEventId: Id<"events">) {
    if (seenSourceRegistrationIds.has(registrationId)) return;
    seenSourceRegistrationIds.add(registrationId);

    const registration = await ctx.db.get(registrationId);
    if (!registration || registration.archivedAt !== undefined) {
      skippedMissingRegistration += 1;
      return;
    }

    const existing = await enrollmentForEvent(ctx, args.targetEvent._id, registration._id);
    if (existing) {
      alreadyExists += 1;
      return;
    }

    await promoteWaitlist(ctx, args.targetEvent._id, registration.gender);
    const status = await registrationStatusForCapacity(ctx, args.targetEvent, registration.gender);
    const now = Date.now();
    await ctx.db.insert("eventRegistrations", {
      eventId: args.targetEvent._id,
      registrationId: registration._id,
      gender: registration.gender,
      registrationStatus: status,
      waitlistedAt: status === "waitlisted" ? now : undefined,
      confirmationStatus: "not_confirmed",
      attendanceStatus: "not_checked_in",
      eligibilityStatus: deriveEligibilityStatus(registration),
      waitlistCarryoverFromEventId,
      createdAt: now,
      updatedAt: now,
    });
    copied += 1;
  }

  for (const sourceStatus of args.sourceStatuses) {
    if (sourceStatus === "waitlisted") {
      for await (const row of ctx.db.query("eventRegistrations").withIndex("by_eventId_and_registrationStatus", q => q.eq("eventId", sourceEvent._id).eq("registrationStatus", "waitlisted"))) {
        if (isCurrentEnrollment(row)) await copyRegistration(enrollmentRegistrationId(row), sourceEvent._id);
      }
      // Existing holding-list records are read-only pending Danielle's retirement/orphan decision.
      continue;
    }

    const rows = await ctx.db
      .query("eventRegistrations")
      .withIndex("by_eventId_and_registrationStatus", (q) =>
        q.eq("eventId", sourceEvent._id).eq("registrationStatus", sourceStatus)
      )
      .take(500);

    for (const row of rows.sort((a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime)) {
      if (isCurrentEnrollment(row)) await copyRegistration(enrollmentRegistrationId(row), sourceEvent._id);
    }
  }

  return {
    copied,
    alreadyExists,
    skippedCapacity,
    skippedMissingRegistration,
    sourceEventId: sourceEvent._id,
    targetEventId: args.targetEvent._id,
  };
}

export const getAll = query({
  args: { adminSecret: v.optional(v.string()),},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const events = await ctx.db.query("events").withIndex("by_startsAt").order("desc").take(100);
    return await Promise.all(
      events.map(async (event) => {
        // Isolate statuses so historical rows cannot hide a new queue. Never return partial counts.
    const registrations = (await Promise.all(
      (["pending", "approved", "waitlisted", "rejected", "withdrawn"] as const).map(async (status) => {
        const statusRows = await ctx.db.query("eventRegistrations")
          .withIndex("by_eventId_and_registrationStatus", q => q.eq("eventId", event._id).eq("registrationStatus", status))
          .take(1001);
        if (statusRows.length > 1000) throw new Error(status + " roster exceeds 1000 rows. Complete counts unavailable; paginated review is required.");
        return statusRows.filter(isCurrentEnrollment);
      })
    )).flat();
        return {
          ...event,
          interestSubmissionClosesAt: interestSubmissionClosesAt(event),
          counts: {
            malePending: registrations.filter((row) => row.gender === "male" && row.registrationStatus === "pending").length,
            maleApproved: registrations.filter((row) => row.gender === "male" && row.registrationStatus === "approved").length,
            maleWaitlisted: registrations.filter(row => row.gender === "male" && row.registrationStatus === "waitlisted").length,
            femalePending: registrations.filter((row) => row.gender === "female" && row.registrationStatus === "pending").length,
            femaleApproved: registrations.filter((row) => row.gender === "female" && row.registrationStatus === "approved").length,
            femaleWaitlisted: registrations.filter(row => row.gender === "female" && row.registrationStatus === "waitlisted").length,
            attended: registrations.filter((row) => row.attendanceStatus === "attended").length,
            noShow: registrations.filter((row) => row.attendanceStatus === "no_show").length,
          },
        };
      })
    );
  },
});

export const getPublicActive = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const events = await ctx.db
      .query("events")
      .withIndex("by_startsAt", (q) => q.gte("startsAt", now))
      .order("asc")
      .take(20);

    const scheduledEvents = events
      .filter((event) => event.status === "scheduled" && canAccessEvent(event))
      .sort((a, b) => a.startsAt - b.startsAt || b._creationTime - a._creationTime)
      .slice(0, 4);

    return await Promise.all(
      scheduledEvents.map(async (event) => {
        const maleUsed = await countCapacityUsed(ctx, event._id, "male");
        const femaleUsed = await countCapacityUsed(ctx, event._id, "female");

        return {
          _id: event._id,
          visibility: event.visibility ?? "default",
          title: event.title,
          eventCode: event.eventCode,
          eventMonth: event.eventMonth,
          location: event.location,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          maleCapacity: event.maleCapacity,
          femaleCapacity: event.femaleCapacity,
          maleAvailable: Math.max(event.maleCapacity - maleUsed, 0),
          femaleAvailable: Math.max(event.femaleCapacity - femaleUsed, 0),
          maleWaitlisted: maleUsed >= event.maleCapacity,
          femaleWaitlisted: femaleUsed >= event.femaleCapacity,
        };
      })
    );
  },
});

// Cacheable legacy callers never receive selected logistics, regardless of identity.
export const getPublicByCode = query({
  args: { eventCode: v.string() },
  handler: async (ctx, args) => {
    const event = await getEventByCode(ctx, args.eventCode.trim());
    if (!event || event.status !== "scheduled" || event.visibility === "selected") return null;
    return publicEventAvailability(ctx, event);
  },
});

export const getPublicByCodeFresh = mutation({
  args: { eventCode: v.string(), sessionHash: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const event = await getEventByCode(ctx, args.eventCode.trim());
    const applicant = await eventSessionApplicant(ctx, args.sessionHash);
    if (!event || event.status !== "scheduled" || !canAccessEvent(event, applicant) ||
        (event.visibility === "selected" && !canReceiveEventMessages(applicant))) return null;
    return publicEventAvailability(ctx, event);
  },
});

async function publicEventAvailability(ctx: ReadCtx, event: Doc<"events">) {
  const now = Date.now();
  if (event.registrationOpensAt && event.registrationOpensAt > now) return null;
  if (event.registrationClosesAt && event.registrationClosesAt < now) return null;

  const maleUsed = await countCapacityUsed(ctx, event._id, "male");
  const femaleUsed = await countCapacityUsed(ctx, event._id, "female");

  return {
    _id: event._id,
    visibility: event.visibility ?? "default",
    title: event.title,
    eventCode: event.eventCode,
    eventMonth: event.eventMonth,
    location: event.location,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    maleCapacity: event.maleCapacity,
    femaleCapacity: event.femaleCapacity,
    maleAvailable: Math.max(event.maleCapacity - maleUsed, 0),
    femaleAvailable: Math.max(event.femaleCapacity - femaleUsed, 0),
    maleWaitlisted: maleUsed >= event.maleCapacity,
    femaleWaitlisted: femaleUsed >= event.femaleCapacity,
  };
}

export const getWaitlistedRegistrationIds = query({
  args: { adminSecret: v.optional(v.string()),},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const activeRegistrationIds = new Set<Id<"registrations">>();
    const waitlistEntries = await ctx.db
      .query("eventWaitlistEntries")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .take(1000);
    for (const row of waitlistEntries) {
      activeRegistrationIds.add(row.registrationId);
    }

    return [...activeRegistrationIds];
  },
});

export const getDetail = query({
  args: { adminSecret: v.optional(v.string()), eventId: v.id("events") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error("Event not found");
    // Isolate statuses so historical rows cannot hide a new queue. Never return partial counts.
    const rows = (await Promise.all(
      (["pending", "approved", "waitlisted", "rejected", "withdrawn"] as const).map(async (status) => {
        const statusRows = await ctx.db.query("eventRegistrations")
          .withIndex("by_eventId_and_registrationStatus", q => q.eq("eventId", args.eventId).eq("registrationStatus", status))
          .take(1001);
        if (statusRows.length > 1000) throw new Error(status + " roster exceeds 1000 rows. Complete counts unavailable; paginated review is required.");
        return statusRows.filter(isCurrentEnrollment);
      })
    )).flat();
    const waitlistRows = await ctx.db.query("eventWaitlistEntries")
      .withIndex("by_eventId_and_status", q => q.eq("eventId", args.eventId).eq("status", "active"))
      .take(1001);
    if (waitlistRows.length > 1000) throw new Error("Legacy waitlist exceeds 1000 rows. Complete roster unavailable; paginated review is required.");
    const linkedInterest = await ctx.db
      .query("interests")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .first();
    const linkedEmail = await ctx.db
      .query("eventRegistrationEmails")
      .withIndex("by_eventId_and_kind", (q) => q.eq("eventId", args.eventId))
      .first();
    const attendee = await ctx.db.query("eventAttendees").withIndex("by_eventId_and_registrationId", q => q.eq("eventId", args.eventId)).first();
    const deleteBlockedReason = event.interestSubmissionsEnabled === true ? "Turn off interest submissions before deleting this event." : attendee ? "Cannot delete an event with attendance history." : rows.length
      ? "Cannot delete an event after someone has signed up."
      : linkedInterest
        ? "Cannot delete an event linked to interest history."
          : linkedEmail
            ? "Cannot delete an event linked to email history."
            : waitlistRows.length
              ? "Cannot delete an event with waitlisted applicants."
              : null;
    return {
      ...event,
      interestSubmissionClosesAt: interestSubmissionClosesAt(event),
      canDelete: deleteBlockedReason === null,
      deleteBlockedReason,
      registrations: await Promise.all(rows.map((row) => serializeEventRegistration(ctx, row))),
      waitlistEntries: await Promise.all(waitlistRows.map((row) => serializeEventWaitlistEntry(ctx, row))),
    };
  },
});

export const getApplicantEvents = query({
  args: { sessionHash: v.string() },
  handler: (ctx, args) => applicantEvents(ctx, args.sessionHash, false),
});

// Current authorization is evaluated on every direct call, without query-cache reuse.
export const getApplicantEventsFresh = mutation({
  args: { sessionHash: v.string() },
  handler: (ctx, args) => applicantEvents(ctx, args.sessionHash, true),
});

async function applicantEvents(ctx: ReadCtx, sessionHash: string, includeSelected: boolean) {
  const registration = await getRegistrationForSession(ctx, sessionHash);
  const rows = await enrollmentsForRegistration(ctx, registration._id);
  const logisticsRestricted = !canReceiveEventMessages(registration);
  const events = await ctx.db.query("events").withIndex("by_startsAt").order("desc").take(100);
  const byEventId = new Map(rows.map(row => [row.eventId, row]));
  const eligibleEvent = await findEligibleInterestSubmissionEvent(ctx, registration._id);
  return {
    logisticsRestricted,
    bannerApplicantId: registration._id,
    bannerCandidates: events.filter(event => !logisticsRestricted && registration.archivedAt === undefined &&
      registration.profileCompletionStatus === "completed" && event.status === "scheduled" && event.startsAt > Date.now() &&
      (!event.registrationOpensAt || event.registrationOpensAt <= Date.now()) &&
      (!event.registrationClosesAt || event.registrationClosesAt >= Date.now()) &&
      !byEventId.has(event._id) && (includeSelected ? canAccessEvent(event, registration) : event.visibility !== "selected"))
      .sort((a, b) => a.startsAt - b.startsAt).map(event => ({ _id: event._id, title: event.title, startsAt: event.startsAt, location: event.location })),
    upcoming: events.filter(event => !logisticsRestricted && event.status === "scheduled" && (includeSelected ? canAccessEvent(event, registration) : event.visibility !== "selected")).map(event => ({
      ...applicantEventDto(event), registration: byEventId.has(event._id) ? withoutCapabilities(byEventId.get(event._id)!) : null,
      canWithdraw: byEventId.has(event._id) && canWithdrawRegistration(byEventId.get(event._id)!, event, Date.now()),
    })),
    history: await Promise.all(rows.map(async row => {
      const event = await ctx.db.get(row.eventId);
      return { _id: row._id, registrationStatus: row.registrationStatus, confirmationStatus: row.confirmationStatus,
        attendanceStatus: row.attendanceStatus, ...(eventReference(event) ? { eventReference: eventReference(event) } : {}),
        event: !logisticsRestricted && event && (includeSelected ? canAccessEvent(event, registration) : event.visibility !== "selected") ? applicantEventDto(event) : null,
        canWithdraw: canWithdrawRegistration(row, event, Date.now()) };
    })),
    canSubmitInterest: !logisticsRestricted && registration.archivedAt === undefined && Boolean(eligibleEvent && (includeSelected || eligibleEvent.visibility !== "selected")),
  };
}

export const getByRegistration = query({
  args: { adminSecret: v.optional(v.string()), registrationId: v.id("registrations") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const rows = await enrollmentsForRegistration(ctx, args.registrationId);
    return withoutCapabilities(await Promise.all(rows.map((row) => serializeEventRegistration(ctx, row))));
  },
});

export const create = mutation({
  args: {
    adminSecret: v.string(),
    title: v.string(),
    eventCode: v.string(),
    eventMonth: v.string(),
    series: v.optional(v.string()),
    description: v.optional(v.string()),
    location: v.string(),
    startsAt: v.number(),
    endsAt: v.number(),
    status: v.optional(eventStatus),
    maleCapacity: v.optional(v.number()),
    femaleCapacity: v.optional(v.number()),
    registrationOpensAt: v.optional(v.number()),
    registrationClosesAt: v.optional(v.number()),
    interestSubmissionClosesAt: v.optional(v.number()),
    adminNotes: v.optional(v.string()),
    visibility: v.optional(v.union(v.literal("default"), v.literal("selected"))),
    selectedApplicantIds: v.optional(v.array(v.id("registrations"))),
    carryOverWaitlist: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    await validateAudience(ctx, args.selectedApplicantIds);
    assertValidEventTimes(args.startsAt, args.endsAt);
    const maleCapacity = args.maleCapacity ?? DEFAULT_EVENT_CAPACITY;
    const femaleCapacity = args.femaleCapacity ?? DEFAULT_EVENT_CAPACITY;
    assertCapacity(maleCapacity, "Male");
    assertCapacity(femaleCapacity, "Female");

    const existingCode = await ctx.db
      .query("events")
      .withIndex("by_eventCode", (q) => q.eq("eventCode", args.eventCode.trim()))
      .first();
    if (existingCode) throw new Error("An event with this code already exists");

    const now = Date.now();
    const eventId = await ctx.db.insert("events", {
      visibility: args.visibility ?? "default",
      selectedApplicantIds: args.selectedApplicantIds ?? [],
      publicEventNumber: await nextEventNumber(ctx),
      title: args.title.trim(),
      eventCode: args.eventCode.trim(),
      eventMonth: args.eventMonth.trim(),
      series: args.series?.trim() || DEFAULT_EVENT_SERIES,
      description: args.description?.trim() || undefined,
      location: args.location.trim(),
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      status: args.status ?? "draft",
      maleCapacity,
      femaleCapacity,
      registrationOpensAt: args.registrationOpensAt,
      registrationClosesAt: args.registrationClosesAt,
      interestSubmissionClosesAt: args.interestSubmissionClosesAt,
      adminNotes: args.adminNotes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });

    const event = await ctx.db.get(eventId);
    if (!event) throw new Error("Event not found after creation");
    if (args.carryOverWaitlist) throw new Error("Automatic cross-event waitlist carryover is retired");
    const carryover = null;
    return { eventId, carryover };
  },
});

export const update = mutation({
  args: {
    adminSecret: v.string(),
    eventId: v.id("events"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    location: v.optional(v.string()),
    startsAt: v.optional(v.number()),
    endsAt: v.optional(v.number()),
    status: v.optional(eventStatus),
    maleCapacity: v.optional(v.number()),
    femaleCapacity: v.optional(v.number()),
    registrationOpensAt: v.optional(v.number()),
    registrationClosesAt: v.optional(v.number()),
    interestSubmissionClosesAt: v.optional(v.number()),
    adminNotes: v.optional(v.string()),
    visibility: v.optional(v.union(v.literal("default"), v.literal("selected"))),
    selectedApplicantIds: v.optional(v.array(v.id("registrations"))),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error("Event not found");
    if (event.interestSubmissionsEnabled === true && (args.status === "cancelled" || args.status === "draft")) {
      throw new Error("Turn off interest submissions before cancelling or drafting this event");
    }
    await validateAudience(ctx, args.selectedApplicantIds);
    await requireAudienceSendExclusion(ctx, event, args.visibility ?? event.visibility ?? "default", args.selectedApplicantIds ?? event.selectedApplicantIds ?? []);
    const publicEventNumber = await ensureEventNumber(ctx, event);
    const startsAt = args.startsAt ?? event.startsAt;
    const endsAt = args.endsAt ?? event.endsAt;
    assertValidEventTimes(startsAt, endsAt);
    if (args.maleCapacity !== undefined) assertCapacity(args.maleCapacity, "Male");
    if (args.femaleCapacity !== undefined) assertCapacity(args.femaleCapacity, "Female");

    // Capacity limits future reservations; lowering it never removes existing places.
    await ctx.db.patch(args.eventId, {
      publicEventNumber,
      visibility: args.visibility ?? event.visibility ?? "default",
      selectedApplicantIds: args.selectedApplicantIds ?? event.selectedApplicantIds ?? [],
      title: args.title?.trim() ?? event.title,
      description: args.description?.trim() || event.description,
      location: args.location?.trim() ?? event.location,
      startsAt,
      endsAt,
      status: args.status ?? event.status,
      maleCapacity: args.maleCapacity ?? event.maleCapacity,
      femaleCapacity: args.femaleCapacity ?? event.femaleCapacity,
      registrationOpensAt: args.registrationOpensAt ?? event.registrationOpensAt,
      registrationClosesAt: args.registrationClosesAt ?? event.registrationClosesAt,
      interestSubmissionClosesAt: args.interestSubmissionClosesAt ?? event.interestSubmissionClosesAt,
      adminNotes: args.adminNotes?.trim() || event.adminNotes,
      updatedAt: Date.now(),
    });
    // A cap reduction is metadata-only: preserve every existing registration.
    // Other edits retain the existing expiry/promotion behavior.
    const lowering = (args.maleCapacity !== undefined && args.maleCapacity < event.maleCapacity) ||
      (args.femaleCapacity !== undefined && args.femaleCapacity < event.femaleCapacity);
    const audienceOnly = Object.keys(args).every(key => ["adminSecret", "eventId", "visibility", "selectedApplicantIds"].includes(key));
    if (!lowering && !audienceOnly) {
      await promoteWaitlist(ctx, event._id, "male");
      await promoteWaitlist(ctx, event._id, "female");
    }
    return args.eventId;
  },
});

// Separate authenticated writer: generic create/update cannot set this flag.
export const setInterestSubmissionsEnabled = mutation({
  args: { adminSecret: v.string(), eventId: v.id("events"), enabled: v.boolean() },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) {
      throw new Error("Unauthorized");
    }
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error("Event not found");
    if (args.enabled) {
      if (event.status !== "scheduled" && event.status !== "completed") {
        throw new Error("Interest submissions require a scheduled or completed event");
      }
      if (event.series !== DEFAULT_EVENT_SERIES || event.eventCode === MANUAL_ADMIN_EVENT_CODE) {
        throw new Error("Only matching events can accept applicant interests");
      }
      // The indexed read and patch share a transaction. Concurrent enables conflict
      // and retry, so another event can never be silently switched off.
      const active = await activeInterestEvent(ctx);
      if (active && active._id !== event._id) {
        throw new Error(`Turn off interest submissions for "${active.title}" before enabling this event.`);
      }
    }
    await ctx.db.patch(event._id, { interestSubmissionsEnabled: args.enabled, updatedAt: Date.now() });
    return { enabled: args.enabled };
  },
});

export const deleteEvent = mutation({
  args: {
    adminSecret: v.string(),
    eventId: v.id("events"),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error("Event not found");

    if (event.interestSubmissionsEnabled === true) throw new Error("Turn off interest submissions before deleting this event");
    const attendee = await ctx.db.query("eventAttendees").withIndex("by_eventId_and_registrationId", q => q.eq("eventId", args.eventId)).first();
    if (attendee) throw new Error("Cannot delete an event with attendance history.");
    const existingRegistration = await ctx.db
      .query("eventRegistrations")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .first();
    if (existingRegistration) {
      throw new Error("Cannot delete an event after someone has signed up.");
    }

    const linkedInterest = await ctx.db
      .query("interests")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .first();
    if (linkedInterest) {
      throw new Error("Cannot delete an event linked to interest history.");
    }

    const linkedEmail = await ctx.db
      .query("eventRegistrationEmails")
      .withIndex("by_eventId_and_kind", (q) => q.eq("eventId", args.eventId))
      .first();
    if (linkedEmail) {
      throw new Error("Cannot delete an event linked to email history.");
    }

    const activeWaitlistEntry = await ctx.db
      .query("eventWaitlistEntries")
      .withIndex("by_eventId_and_status", (q) => q.eq("eventId", args.eventId).eq("status", "active"))
      .first();
    if (activeWaitlistEntry) {
      throw new Error("Cannot delete an event with waitlisted applicants.");
    }

    await ctx.db.delete(args.eventId);
    return args.eventId;
  },
});

export const carryOverRegistrations = mutation({
  args: {
    adminSecret: v.string(),
    sourceEventId: v.id("events"),
    targetEventId: v.id("events"),
    sourceStatuses: v.array(carryoverSourceStatus),
    overrideCapacity: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const targetEvent = await ctx.db.get(args.targetEventId);
    if (!targetEvent) throw new Error("Target event not found");
    if (targetEvent.status === "completed" || targetEvent.status === "cancelled") {
      throw new Error("Cannot carry registrations into a completed or cancelled event");
    }
    const sourceStatuses = [...new Set(args.sourceStatuses)];
    if (!sourceStatuses.length) {
      throw new Error("Select at least one source status");
    }

    return await carryOverRegistrationsFromEvent(ctx, {
      sourceEventId: args.sourceEventId,
      targetEvent,
      sourceStatuses,
      overrideCapacity: args.overrideCapacity,
    });
  },
});

export const moveEventRegistrationsToAprilWaitlist = mutation({ args: { eventId: v.id("events") }, handler: async () => { throw new Error("Legacy cross-event migration is retired; no data changed"); } });

export const registerForEvent = mutation({
  args: {
    sessionHash: v.string(),
    eventId: v.id("events"),
  },
  handler: async (ctx, args) => {
    const registration = await getRegistrationForSession(ctx, args.sessionHash);
    requireEventMessagingEligibility(registration);
    assertNotArchived(registration);
    requireCompletedProfile(registration);
    const event = await ctx.db.get(args.eventId);
    requireEventAccess(event, registration);
    if (!event) throw new Error("Event not found");
    if (event.status !== "scheduled") throw new Error("Event registration is not open");
    const now = Date.now();
    if (event.registrationOpensAt && event.registrationOpensAt > now) throw new Error("Event registration is not open yet");
    if (event.registrationClosesAt && event.registrationClosesAt < now) throw new Error("Event registration is closed");

    const existing = await enrollmentForEvent(ctx, event._id, registration._id);
    if (existing && !["withdrawn", "rejected"].includes(existing.registrationStatus)) {
      return { eventRegistrationId: existing._id, registrationStatus: existing.registrationStatus, event: applicantEventDto(event), registration: await withCurrentAge(ctx, registration) };
    }

    await promoteWaitlist(ctx, event._id, registration.gender);
    const registrationStatus = await registrationStatusForCapacity(ctx, event, registration.gender);
    const payload = {
      eventId: event._id,
      registrationId: registration._id,
      gender: registration.gender,
      registrationStatus,
      waitlistedAt: registrationStatus === "waitlisted" ? now : undefined,
      approvedAt: undefined,
      confirmationStatus: "confirmed" as const,
      attendanceStatus: "not_checked_in" as const,
      eligibilityStatus: deriveEligibilityStatus(registration),
      confirmedAt: now,
      confirmationRequestedAt: undefined,
      confirmationExpiresAt: undefined,
      cancelledAt: undefined,
      rejectedAt: undefined,
      receiptAttempt: (existing?.receiptAttempt ?? 0) + 1,
      registrationReceivedEmailSentAt: undefined,
      registrationReceivedEmailError: undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, { ...payload, registrationId: existing.registrationId });
      return { eventRegistrationId: existing._id, registrationStatus, event: applicantEventDto(event), registration: await withCurrentAge(ctx, registration) };
    }

    const eventRegistrationId = await ctx.db.insert("eventRegistrations", payload);
    return { eventRegistrationId, registrationStatus, event: applicantEventDto(event), registration: await withCurrentAge(ctx, registration) };
  },
});

// Nov14 admin-only exception: public registration remains unchanged.
function postclosureAdmin(event: Doc<"events">, now: number) {
  return event.eventCode === "nov26" && event.startsAt === 1794681900000 && event.status === "scheduled" && Boolean(event.registrationClosesAt && event.registrationClosesAt < now);
}
async function adminCapacityStatus(ctx: MutationCtx, event: Doc<"events">, gender: "male" | "female") {
  for await (const row of ctx.db.query("eventRegistrations").withIndex("by_eventId_and_gender_and_registrationStatus", q => q.eq("eventId", event._id).eq("gender", gender).eq("registrationStatus", "waitlisted"))) {
    if (isCurrentEnrollment(row)) return "waitlisted" as const;
  }
  return registrationStatusForCapacity(ctx, event, gender);
}
export const addRegistration = mutation({
  args: {
    adminSecret: v.string(),
    registrationId: v.id("registrations"),
    eventId: v.id("events"),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const registration = await ctx.db.get(args.registrationId);
    if (!registration) throw new Error("Profile not found");
    requireEventMessagingEligibility(registration);
    assertNotArchived(registration);

    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error("Event not found");
    if (event.status === "cancelled" || event.status === "completed") throw new Error("Event registration is closed");
    const now = Date.now();
    if (event.registrationOpensAt && event.registrationOpensAt > now) throw new Error("Event registration is not open yet");
    const adminLate = postclosureAdmin(event, now);
    if (!adminLate && event.registrationClosesAt && event.registrationClosesAt < now) throw new Error("Event registration is closed");

    const existing = await enrollmentForEvent(ctx, event._id, registration._id);
    if (existing && !["withdrawn", "rejected"].includes(existing.registrationStatus)) {
      return { eventRegistrationId: existing._id, registrationStatus: existing.registrationStatus, event, registration: await withCurrentAge(ctx, registration) };
    }

    if (!adminLate) await promoteWaitlist(ctx, event._id, registration.gender);
    const registrationStatus = adminLate ? await adminCapacityStatus(ctx, event, registration.gender) : await registrationStatusForCapacity(ctx, event, registration.gender);
    const payload = {
      eventId: event._id,
      registrationId: registration._id,
      gender: registration.gender,
      registrationStatus,
      waitlistedAt: registrationStatus === "waitlisted" ? now : undefined,
      approvedAt: undefined,
      confirmationStatus: adminLate ? existing?.confirmationStatus ?? "not_confirmed" as const : "confirmed" as const,
      attendanceStatus: "not_checked_in" as const,
      eligibilityStatus: deriveEligibilityStatus(registration),
      confirmedAt: adminLate ? existing?.confirmedAt : now,
      confirmationRequestedAt: adminLate ? existing?.confirmationRequestedAt : undefined,
      confirmationExpiresAt: adminLate ? existing?.confirmationExpiresAt : undefined,
      cancelledAt: undefined,
      rejectedAt: undefined,
      adminNotes: adminLate ? [existing?.adminNotes, "Authenticated admin postclosure add5591; confirmation preserved; no email or queue processing."].filter(Boolean).join("\n") : existing?.adminNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, { ...payload, registrationId: existing.registrationId });
      return { eventRegistrationId: existing._id, registrationStatus, event, registration: await withCurrentAge(ctx, registration) };
    }

    const eventRegistrationId = await ctx.db.insert("eventRegistrations", payload);
    return { eventRegistrationId, registrationStatus, event, registration: await withCurrentAge(ctx, registration) };
  },
});

// Explicit one-person admin exception, separate from every ordinary registration path.
export const forceRegisterWaitlisted = mutation({
  args: {
    adminSecret: v.string(),
    eventRegistrationId: v.id("eventRegistrations"),
    confirmCapacityOverride: v.literal(true),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    const event = await ctx.db.get(row.eventId);
    if (!event) throw new Error("Event not found");
    const now = Date.now();
    if (postclosureAdmin(event, now) && row.registrationStatus === "pending") return row._id;
    if (row.registrationStatus !== "waitlisted") throw new Error("Only an existing waitlisted registration can be force-registered");
    if (event.status === "cancelled" || event.status === "completed") throw new Error("Event registration is closed");
    if (event.registrationOpensAt && event.registrationOpensAt > now) throw new Error("Event registration is not open yet");
    if (!postclosureAdmin(event, now) && event.registrationClosesAt && event.registrationClosesAt < now) throw new Error("Event registration is closed");
    const registration = await ctx.db.get(enrollmentRegistrationId(row));
    if (!registration) throw new Error("Profile not found");
    assertNotArchived(registration);
    if (confirmationExpired(row, now) || row.confirmationStatus === "cancelled") throw new Error("Renew the applicant's confirmation before force-registering");
    // Preserve confirmation, attendance, payment, profile approval and queue history.
    // Pending reserves a place; approval remains its own explicit admin action.
    await ctx.db.patch(row._id, { registrationStatus: "pending", approvedAt: undefined, adminNotes: postclosureAdmin(event, now) ? [row.adminNotes, "Authenticated explicit capacity override to Pending5591; confirmation preserved; no email or queue processing."].filter(Boolean).join("\n") : row.adminNotes, updatedAt: now });
    return row._id;
  },
});

export const updateRegistrationStatus = mutation({
  args: {
    adminSecret: v.string(),
    eventRegistrationId: v.id("eventRegistrations"),
    registrationStatus: eventRegistrationStatus,
    overrideCapacity: v.optional(v.boolean()),
    adminNotes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    const event = await ctx.db.get(row.eventId);
    if (!event) throw new Error("Event not found");
    const now = Date.now();
    const adminLate = postclosureAdmin(event, now);
    if (adminLate && row.registrationStatus === args.registrationStatus && !args.adminNotes && !args.overrideCapacity) return row._id;

    if (["pending", "approved", "waitlisted"].includes(args.registrationStatus)) assertNotArchived(await ctx.db.get(enrollmentRegistrationId(row)));
    if (args.overrideCapacity) throw new Error("Capacity overrides are not allowed");
    if (args.registrationStatus === "approved" && row.registrationStatus !== "pending" && row.registrationStatus !== "approved") throw new Error("Only Pending registrations may be approved");
    if (args.registrationStatus === "waitlisted") throw new Error("Waitlisting is determined by capacity");
    if (row.registrationStatus === "waitlisted" && args.registrationStatus === "pending") {
      if (!adminLate) await promoteWaitlist(ctx, event._id, row.gender);
      return row._id; // Preserve queue position; manual clicks cannot jump the queue.
    }
    let nextStatus: EventRegistration["registrationStatus"] = args.registrationStatus;
    if (nextStatus === "pending" && !reservesCapacity(row.registrationStatus)) {
      if (!adminLate) await promoteWaitlist(ctx, event._id, row.gender);
      nextStatus = adminLate ? await adminCapacityStatus(ctx, event, row.gender) : await registrationStatusForCapacity(ctx, event, row.gender);
    }
    await ctx.db.patch(row._id, {
      registrationStatus: nextStatus,
      waitlistedAt: nextStatus === "waitlisted" ? now : row.waitlistedAt,
      approvedAt: nextStatus === "approved" ? row.approvedAt ?? now : undefined,
      rejectedAt: args.registrationStatus === "rejected" ? row.rejectedAt ?? now : row.rejectedAt,
      cancelledAt: args.registrationStatus === "withdrawn" ? row.cancelledAt ?? now : row.cancelledAt,
      adminNotes: adminLate ? [args.adminNotes?.trim() || row.adminNotes, "Authenticated admin postclosure status change5591; confirmation preserved; no queue processing."].filter(Boolean).join("\n") : args.adminNotes?.trim() || row.adminNotes,
      updatedAt: now,
    });
    if (!adminLate) await promoteWaitlist(ctx, row.eventId, row.gender);
    return row._id;
  },
});

export const updateAttendanceStatus = mutation({
  args: {
    adminSecret: v.string(),
    eventRegistrationId: v.id("eventRegistrations"),
    attendanceStatus: eventAttendanceStatus,
  },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    const now = Date.now();
    await ctx.db.patch(row._id, {
      attendanceStatus: args.attendanceStatus,
      checkedInAt: args.attendanceStatus === "attended" ? row.checkedInAt ?? now : row.checkedInAt,
      noShowMarkedAt: args.attendanceStatus === "no_show" ? row.noShowMarkedAt ?? now : row.noShowMarkedAt,
      updatedAt: now,
    });
    return row._id;
  },
});

export const updateRegistrationConfirmation = mutation({
  args: {
    adminSecret: v.string(),
    eventRegistrationId: v.id("eventRegistrations"),
    confirmationStatus: eventConfirmationStatus,
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    if (args.confirmationStatus === "confirmed") requireEventMessagingEligibility(await ctx.db.get(enrollmentRegistrationId(row)));
    if (args.confirmationStatus !== "cancelled") assertNotArchived(await ctx.db.get(enrollmentRegistrationId(row)));
    if (row.registrationStatus === "rejected" && args.confirmationStatus === "confirmed") {
      throw new Error("Rejected event registrations cannot be confirmed");
    }

    const now = Date.now();
    const patch =
      args.confirmationStatus === "confirmed"
        ? {
            confirmationStatus: "confirmed" as const,
            confirmedAt: row.confirmedAt ?? now,
            updatedAt: now,
          }
        : args.confirmationStatus === "cancelled"
          ? {
              registrationStatus: "withdrawn" as const,
              confirmationStatus: "cancelled" as const,
              cancelledAt: row.cancelledAt ?? now,
              updatedAt: now,
            }
          : {
              confirmationStatus: "not_confirmed" as const,
              confirmedAt: undefined,
              updatedAt: now,
            };
    await ctx.db.patch(row._id, patch);
    if (args.confirmationStatus === "cancelled") await promoteWaitlist(ctx, row.eventId, row.gender);
    return row._id;
  },
});

export const verifyEventRegistrationStatusAxes = query({
  args: { adminSecret: v.optional(v.string()),},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const rows = (await ctx.db.query("eventRegistrations").take(1000)).filter(isCurrentEnrollment);
    return {
      checked: rows.length,
      byRegistrationStatus: rows.reduce<Record<string, number>>((counts, row) => {
        counts[row.registrationStatus] = (counts[row.registrationStatus] ?? 0) + 1;
        return counts;
      }, {}),
      byConfirmationStatus: rows.reduce<Record<string, number>>((counts, row) => {
        counts[row.confirmationStatus] = (counts[row.confirmationStatus] ?? 0) + 1;
        return counts;
      }, {}),
    };
  },
});

export const requestConfirmation = mutation({
  args: {
    adminSecret: v.string(),
    eventRegistrationId: v.id("eventRegistrations"),
  },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    requireEventMessagingEligibility(await ctx.db.get(enrollmentRegistrationId(row)));
    assertNotArchived(await ctx.db.get(enrollmentRegistrationId(row)));
    const event = await ctx.db.get(row.eventId);
    requireEventAccess(event, await ctx.db.get(enrollmentRegistrationId(row)));
    if (!event) throw new Error("Event not found");
    if (event.status === "completed" || event.status === "cancelled") {
      throw new Error("Notification actions are locked for completed or cancelled events");
    }
    const now = Date.now();
    await ctx.db.patch(row._id, {
      confirmationStatus: "not_confirmed",
      confirmedAt: undefined,
      confirmationRequestedAt: now,
      confirmationExpiresAt: now + 24 * 60 * 60 * 1000,
      updatedAt: now,
    });
    return row._id;
  },
});

export const withdrawParticipation = mutation({
  args: { sessionHash: v.string(), eventRegistrationId: v.id("eventRegistrations") },
  handler: async (ctx, args) => {
    const registration = await getRegistrationForSession(ctx, args.sessionHash);
    const row = await ctx.db.get(args.eventRegistrationId);
    if (!row || !isCurrentEnrollment(row) || enrollmentRegistrationId(row) !== registration._id) throw new Error("Event registration not found");
    // Safe retries neither rewrite timestamps nor affect other applicants.
    if (row.registrationStatus === "withdrawn" && row.confirmationStatus === "cancelled") return row._id;
    const now = Date.now();
    if (!canWithdrawRegistration(row, await ctx.db.get(row.eventId), now)) {
      throw new Error("This event registration cannot be withdrawn");
    }
    await ctx.db.patch(row._id, {
      registrationStatus: "withdrawn", confirmationStatus: "cancelled",
      cancelledAt: now, updatedAt: now,
      confirmationRequestedAt: undefined, confirmationExpiresAt: undefined,
    });
    // Deliberately do not promote anyone, send mail, or change selection/capacity.
    return row._id;
  },
});

export const confirmParticipation = mutation({
  args: {
    sessionHash: v.string(),
    eventRegistrationId: v.id("eventRegistrations"),
  },
  handler: async (ctx, args) => {
    const registration = await getRegistrationForSession(ctx, args.sessionHash);
    requireEventMessagingEligibility(registration);
    assertNotArchived(registration);
    const row = await ctx.db.get(args.eventRegistrationId);
    if (!row || !isCurrentEnrollment(row) || enrollmentRegistrationId(row) !== registration._id) throw new Error("Event registration not found");
    requireEventAccess(await ctx.db.get(row.eventId), registration);
    if ((reservesCapacity(row.registrationStatus) || row.registrationStatus === "waitlisted") && confirmationStatusForRow(row) === "confirmed") {
      return row._id;
    }
    if (row.confirmationRequestedAt !== undefined && row.confirmationExpiresAt !== undefined && row.confirmationExpiresAt < Date.now()) {
      throw new Error("Confirmation window has expired");
    }
    if ((row.registrationStatus === "withdrawn" || row.registrationStatus === "waitlisted") && (row.confirmationRequestedAt === undefined || row.confirmationExpiresAt === undefined)) {
      throw new Error("This event registration cannot be confirmed");
    }
    if (
      row.registrationStatus !== "pending" &&
      row.registrationStatus !== "approved" &&
      row.registrationStatus !== "waitlisted" &&
      row.registrationStatus !== "withdrawn"
    ) {
      throw new Error("This event registration cannot be confirmed");
    }
    if (row.registrationStatus === "withdrawn") await promoteWaitlist(ctx, row.eventId, row.gender);
    await ctx.db.patch(row._id, {
      registrationStatus: row.registrationStatus === "withdrawn" ? await registrationStatusForCapacity(ctx, (await ctx.db.get(row.eventId))!, row.gender) : row.registrationStatus,
      waitlistedAt: row.registrationStatus === "withdrawn" ? Date.now() : row.waitlistedAt,
      confirmationStatus: "confirmed",
      confirmedAt: Date.now(),
      updatedAt: Date.now(),
    });
    return row._id;
  },
});

export const expireUnconfirmed = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = [];
    for (const status of ["pending", "approved", "waitlisted"] as const) {
      for await (const row of ctx.db.query("eventRegistrations").withIndex("by_registrationStatus", q => q.eq("registrationStatus", status))) {
        if (confirmationExpired(row, now)) {
          await ctx.db.patch(row._id, {
            registrationStatus: "withdrawn",
            confirmationStatus: "cancelled",
            cancelledAt: now,
            updatedAt: now,
          });
          expired.push(row);
        }
      }
    }
    for (const row of expired) await promoteWaitlist(ctx, row.eventId, row.gender);
    return { cancelled: expired.length };
  },
});

export const claimRegistrationReceivedEmailV2 = mutation({
  args: { eventRegistrationId: v.id("eventRegistrations"), adminSecret: v.string(), token: v.string(), receiptAttempt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    requireEventMessagingEligibility(await ctx.db.get(enrollmentRegistrationId(row)));
    if (args.receiptAttempt !== undefined && args.receiptAttempt !== (row.receiptAttempt ?? 0)) return { claimed: false };
    if (row.registrationReceivedEmailSentAt || !["pending", "waitlisted"].includes(row.registrationStatus)) return { claimed: false };
    const key = "event-registration-received/" + row._id + "/" + (row.receiptAttempt ?? 0);
    const existing = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", key)).unique();
    const now = Date.now();
    if (existing?.sentAt) return { claimed: false };
    if (existing && existing.protocol !== "v2") return { claimed: false, error: "Legacy receipt history cannot be adopted by V2; use the legacy default sender" };
    if (await ctx.db.query("eventSensitiveSends").withIndex("by_key", q => q.eq("key", key)).unique()) return { claimed: false, error: "Sensitive email unresolved; explicit provider reconciliation required" };
    if (existing && existing.leaseUntil > now) return { claimed: false, error: "Receipt delivery in progress; retry later" };
    if (existing && now - existing.firstAttemptAt >= 23 * 60 * 60 * 1000) return { claimed: false, error: "Receipt delivery uncertain; manual reconciliation required" };
    const [event, registration] = await Promise.all([ctx.db.get(row.eventId), ctx.db.get(enrollmentRegistrationId(row))]);
    if (!event || !registration) throw new Error("Missing receipt records");
    assertNotArchived(registration);
    const eventReference = "Event #" + await ensureEventNumber(ctx, event);
    const referenceOnly = !canAccessEvent(event, registration) || existing?.referenceOnly === true;
    const payload = { name: existing?.name ?? registration.name, email: registration.email,
      eventTitle: referenceOnly ? undefined : existing?.eventTitle ?? event.title, eventReference, referenceOnly,
      registrationStatus: row.registrationStatus as "pending" | "waitlisted" };
    if (existing && (existing.registrationStatus !== row.registrationStatus || existing.email !== registration.email)) return { claimed: false, error: "Receipt status changed; manual reconciliation required" };
    if (existing) await ctx.db.patch(existing._id, { token: args.token, leaseUntil: now + 120000, eventReference, referenceOnly });
    else await ctx.db.insert("receiptDeliveries", { protocol: "v2", key, token: args.token, leaseUntil: now + 120000, firstAttemptAt: now, ...payload });
    return { claimed: true, key, name: payload.name, email: payload.email, eventTitle: payload.eventTitle, eventReference: payload.eventReference, referenceOnly: payload.referenceOnly, registrationStatus: payload.registrationStatus };
  },
});
export const validateRegistrationReceivedEmailV2 = mutation({
  args: { eventRegistrationId: v.id("eventRegistrations"), adminSecret: v.string(), key: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const row = await ctx.db.get(args.eventRegistrationId);
    const delivery = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", args.key)).unique();
    if (!row || !isCurrentEnrollment(row) || !delivery || delivery.protocol !== "v2" || delivery.token !== args.token || delivery.sentAt || delivery.leaseUntil <= Date.now()
      || args.key !== "event-registration-received/" + row._id + "/" + (row.receiptAttempt ?? 0)) throw new Error("Receipt claim is no longer current");
    const recipient = await ctx.db.get(enrollmentRegistrationId(row));
    assertNotArchived(recipient);
    requireEventMessagingEligibility(recipient);
    if (!recipient || recipient.email !== delivery.email) throw new Error("Receipt recipient changed");
    if (!["pending", "waitlisted"].includes(row.registrationStatus) || row.registrationStatus !== delivery.registrationStatus) throw new Error("Receipt status changed");
    const event = await ctx.db.get(row.eventId);
    if (!event) throw new Error("Missing receipt event");
    const eventReference = "Event #" + await ensureEventNumber(ctx, event);
    const referenceOnly = !canAccessEvent(event, recipient) || delivery.referenceOnly === true;
    const eventTitle = referenceOnly ? undefined : event.title;
    if (!referenceOnly) await armSensitiveSend(ctx, event._id, recipient._id, args.key, args.token);
    await ctx.db.patch(delivery._id, { eventReference, referenceOnly });
    return { name: recipient.name, email: recipient.email, eventTitle, eventReference, referenceOnly, registrationStatus: row.registrationStatus as "pending" | "waitlisted" };
  },
});

export const recordRegistrationReceivedEmailFailureV2 = mutation({
  args: { eventRegistrationId: v.id("eventRegistrations"), adminSecret: v.string(), key: v.string(), token: v.string(), error: v.optional(v.string()), uncertain: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const delivery = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", args.key)).unique();
    if (!delivery || delivery.protocol !== "v2" || delivery.token !== args.token || delivery.sentAt) return;
    const row = await ctx.db.get(args.eventRegistrationId);
    if (!row || args.key.split("/")[1] !== String(row._id)) return;
    await settleSensitiveSend(ctx, args.key, args.token, args.uncertain === true);
    await ctx.db.patch(delivery._id, { leaseUntil: 0, error: args.error, sentAt: args.error ? undefined : Date.now() });
    if (args.key === "event-registration-received/" + row._id + "/" + (row.receiptAttempt ?? 0)) await ctx.db.patch(row._id, { registrationReceivedEmailSentAt: args.error ? undefined : Date.now(), registrationReceivedEmailError: args.error });
  },
});

export const claimEventRegistrationEmailV2 = mutation({
  args: { adminSecret: v.optional(v.string()),
    eventRegistrationId: v.id("eventRegistrations"),
    kind: eventRegistrationEmailKind,
    force: v.optional(v.boolean()),
    token: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    const [event, registration] = await Promise.all([ctx.db.get(row.eventId), ctx.db.get(enrollmentRegistrationId(row))]);
    if (!event || !registration) throw new Error("Event registration is missing related records");
    requireEventAccess(event, registration);
    requireEventMessagingEligibility(registration);
    assertNotArchived(registration);
    if (event.status === "completed" || event.status === "cancelled") {
      throw new Error("Notification actions are locked for completed or cancelled events");
    }

    const existing = await ctx.db
      .query("eventRegistrationEmails")
      .withIndex("by_eventRegistrationId_and_kind", (q) =>
        q.eq("eventRegistrationId", row._id).eq("kind", args.kind)
      )
      .unique();
    if (existing && existing.protocol !== "v2") {
      if (existing.sentAt && !args.force) return { claimed: false, alreadySent: true };
      throw new Error("Legacy notification history cannot be adopted by V2; use the legacy default sender");
    }
    if (existing && await ctx.db.query("eventSensitiveSends").withIndex("by_key", q => q.eq("key", String(existing._id))).unique()) throw new Error("Sensitive email unresolved; explicit provider reconciliation required");
    if (existing && (existing.claimUntil ?? 0) > Date.now()) throw new Error("Email claim in progress; retry later");
    if (existing?.sentAt && !args.force) {
      return { claimed: false, alreadySent: true };
    }

    const now = Date.now();
    const emailId = existing?._id ?? await ctx.db.insert("eventRegistrationEmails", {
      protocol: "v2",
      eventRegistrationId: row._id,
      eventId: row.eventId,
      registrationId: enrollmentRegistrationId(row),
      kind: args.kind,
      createdAt: now,
      updatedAt: now,
    });
    const attemptToken = args.token;
    await ctx.db.patch(emailId, {
      attemptToken, claimUntil: now + 120000,
      registrationId: enrollmentRegistrationId(row),
      error: undefined,
      updatedAt: now,
    });

    return {
      claimed: true,
      alreadySent: false,
      emailId, attemptToken,
      name: registration.name,
      email: registration.email,
      eventTitle: event.title,
      eventStartsAt: event.startsAt,
      eventLocation: event.location,
      kind: args.kind,
    };
  },
});

/** Run after token issuance, immediately before invoking the mail provider. */
export const validateEventRegistrationEmailV2 = mutation({
  args: { adminSecret: v.string(), emailId: v.id("eventRegistrationEmails"), token: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const email = await ctx.db.get(args.emailId);
    if (!email || email.protocol !== "v2") throw new Error("V2 email claim not found");
    if (email.attemptToken !== args.token || (email.claimUntil ?? 0) <= Date.now()) throw new Error("Email claim is no longer current");
    const enrollment = await ctx.db.get(email.eventRegistrationId);
    requireCurrentEnrollment(enrollment);
    requireEventMessagingEligibility(await ctx.db.get(enrollmentRegistrationId(enrollment)));
    assertNotArchived(await ctx.db.get(enrollmentRegistrationId(enrollment)));
    if (email.registrationId !== enrollmentRegistrationId(enrollment)) throw new Error("Email ownership changed; create a new claim");
    const event = await ctx.db.get(email.eventId);
    if (!event || event.status === "completed" || event.status === "cancelled") throw new Error("Notification actions are locked for completed or cancelled events");
    const recipient = await ctx.db.get(enrollmentRegistrationId(enrollment));
    requireEventAccess(event, recipient);
    if (!recipient) throw new Error("Recipient not found");
    await armSensitiveSend(ctx, event._id, recipient._id, String(email._id), args.token!);
    return { name: recipient.name, email: recipient.email, eventTitle: event.title, eventStartsAt: event.startsAt, eventLocation: event.location, kind: email.kind };
  },
});

export const recordEventRegistrationEmailSuccessV2 = mutation({
  args: { adminSecret: v.optional(v.string()),
    emailId: v.id("eventRegistrationEmails"),
    token: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const email = await ctx.db.get(args.emailId);
    if (!email || email.protocol !== "v2" || email.attemptToken !== args.token) return;
    await settleSensitiveSend(ctx, String(email._id), args.token!, false);
    await ctx.db.patch(args.emailId, { claimUntil: 0,
      sentAt: Date.now(),
      error: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const recordEventRegistrationEmailFailureV2 = mutation({
  args: { adminSecret: v.optional(v.string()),
    emailId: v.id("eventRegistrationEmails"),
    token: v.string(), uncertain: v.optional(v.boolean()),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const email = await ctx.db.get(args.emailId);
    if (!email || email.protocol !== "v2" || email.attemptToken !== args.token) return;
    await settleSensitiveSend(ctx, String(email._id), args.token!, args.uncertain === true);
    await ctx.db.patch(args.emailId, { claimUntil: 0,
      sentAt: undefined,
      error: args.error,
      updatedAt: Date.now(),
    });
  },
});

// Immutable e048 senders use these default-only endpoints. Never infer V2 ownership.
export const claimRegistrationReceivedEmail = mutation({
  args: { eventRegistrationId: v.id("eventRegistrations"), adminSecret: v.string(), token: v.string(), receiptAttempt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    await requireLegacyPublicEvent(ctx, row.eventId);
    requireEventMessagingEligibility(await ctx.db.get(enrollmentRegistrationId(row)));
    if (args.receiptAttempt !== undefined && args.receiptAttempt !== (row.receiptAttempt ?? 0)) return { claimed: false };
    if (row.registrationReceivedEmailSentAt || !["pending", "waitlisted"].includes(row.registrationStatus)) return { claimed: false };
    const key = "event-registration-received/" + row._id + "/" + (row.receiptAttempt ?? 0);
    const existing = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", key)).unique();
    const now = Date.now();
    if (existing?.protocol === "v2") return { claimed: false, error: "V2 receipt ownership cannot be used by legacy sender" };
    if (existing?.sentAt) return { claimed: false };
    if (existing && existing.leaseUntil > now) return { claimed: false, error: "Receipt delivery in progress; retry later" };
    if (existing && now - existing.firstAttemptAt >= 23 * 60 * 60 * 1000) return { claimed: false, error: "Receipt delivery uncertain; manual reconciliation required" };
    const [event, registration] = await Promise.all([ctx.db.get(row.eventId), ctx.db.get(enrollmentRegistrationId(row))]);
    if (!event || !registration) throw new Error("Missing receipt records");
    assertNotArchived(registration);
    const payload = { name: registration.name, email: registration.email, eventTitle: event.title, registrationStatus: row.registrationStatus as "pending" | "waitlisted" };
    if (existing && (existing.registrationStatus !== row.registrationStatus || existing.email !== registration.email)) return { claimed: false, error: "Receipt status changed; manual reconciliation required" };
    if (existing) await ctx.db.patch(existing._id, { token: args.token, leaseUntil: now + 120000 });
    else await ctx.db.insert("receiptDeliveries", { key, token: args.token, leaseUntil: now + 120000, firstAttemptAt: now, ...payload });
    await exposeLegacyNamedSend(ctx, row.eventId);
    return { claimed: true, key, name: existing?.name ?? payload.name, email: existing?.email ?? payload.email, eventTitle: existing?.eventTitle ?? payload.eventTitle, registrationStatus: payload.registrationStatus };
  },
});
/** Admission messaging only; payment receipts remain independent. */
export const validateRegistrationReceivedEmail = mutation({
  args: { eventRegistrationId: v.id("eventRegistrations"), adminSecret: v.string(), key: v.string(), token: v.string() },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const row = await ctx.db.get(args.eventRegistrationId);
    const delivery = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", args.key)).unique();
    if (!row || !isCurrentEnrollment(row) || !delivery || delivery.protocol === "v2" || delivery.token !== args.token || delivery.sentAt || delivery.leaseUntil <= Date.now()
      || args.key !== "event-registration-received/" + row._id + "/" + (row.receiptAttempt ?? 0)) throw new Error("Receipt claim is no longer current");
    await exposeLegacyNamedSend(ctx, row.eventId);
    const recipient = await ctx.db.get(enrollmentRegistrationId(row));
    assertNotArchived(recipient);
    requireEventMessagingEligibility(recipient);
    if (!recipient || recipient.email !== delivery.email) throw new Error("Receipt recipient changed");
    if (!["pending", "waitlisted"].includes(row.registrationStatus) || row.registrationStatus !== delivery.registrationStatus) throw new Error("Receipt status changed");
  },
});

export const recordRegistrationReceivedEmailFailure = mutation({
  args: { eventRegistrationId: v.id("eventRegistrations"), adminSecret: v.string(), key: v.string(), token: v.string(), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const delivery = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", args.key)).unique();
    if (!delivery || delivery.protocol === "v2" || delivery.token !== args.token || delivery.sentAt) return;
    const row = await ctx.db.get(args.eventRegistrationId);
    if (!row || args.key !== "event-registration-received/" + row._id + "/" + (row.receiptAttempt ?? 0)) return;
    await ctx.db.patch(delivery._id, { leaseUntil: 0, error: args.error, sentAt: args.error ? undefined : Date.now() });
    await ctx.db.patch(row._id, { registrationReceivedEmailSentAt: args.error ? undefined : Date.now(), registrationReceivedEmailError: args.error });
  },
});

export const claimEventRegistrationEmail = mutation({
  args: { adminSecret: v.optional(v.string()),
    eventRegistrationId: v.id("eventRegistrations"),
    kind: eventRegistrationEmailKind,
    force: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const row = await ctx.db.get(args.eventRegistrationId);
    requireCurrentEnrollment(row);
    await requireLegacyPublicEvent(ctx, row.eventId);
    const [event, registration] = await Promise.all([ctx.db.get(row.eventId), ctx.db.get(enrollmentRegistrationId(row))]);
    if (!event || !registration) throw new Error("Event registration is missing related records");
    requireEventMessagingEligibility(registration);
    assertNotArchived(registration);
    if (event.status === "completed" || event.status === "cancelled") {
      throw new Error("Notification actions are locked for completed or cancelled events");
    }

    const existing = await ctx.db
      .query("eventRegistrationEmails")
      .withIndex("by_eventRegistrationId_and_kind", (q) =>
        q.eq("eventRegistrationId", row._id).eq("kind", args.kind)
      )
      .unique();
    if (existing?.protocol === "v2") throw new Error("V2 email ownership cannot be used by legacy sender");
    if (existing?.sentAt && !args.force) {
      return { claimed: false, alreadySent: true };
    }

    const now = Date.now();
    const emailId = existing?._id ?? await ctx.db.insert("eventRegistrationEmails", {
      eventRegistrationId: row._id,
      eventId: row.eventId,
      registrationId: enrollmentRegistrationId(row),
      kind: args.kind,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(emailId, {
      registrationId: enrollmentRegistrationId(row),
      error: undefined,
      updatedAt: now,
    });

    await exposeLegacyNamedSend(ctx, row.eventId);
    return {
      claimed: true,
      alreadySent: false,
      emailId,
      name: registration.name,
      email: registration.email,
      eventTitle: event.title,
      eventStartsAt: event.startsAt,
      eventLocation: event.location,
      kind: args.kind,
    };
  },
});

/** Run after token issuance, immediately before invoking the mail provider. */
export const validateEventRegistrationEmail = mutation({
  args: { adminSecret: v.string(), emailId: v.id("eventRegistrationEmails") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const email = await ctx.db.get(args.emailId);
    if (!email || email.protocol === "v2") throw new Error("Legacy email claim not found");
    await exposeLegacyNamedSend(ctx, email.eventId);
    const enrollment = await ctx.db.get(email.eventRegistrationId);
    requireCurrentEnrollment(enrollment);
    requireEventMessagingEligibility(await ctx.db.get(enrollmentRegistrationId(enrollment)));
    assertNotArchived(await ctx.db.get(enrollmentRegistrationId(enrollment)));
    if (email.registrationId !== enrollmentRegistrationId(enrollment)) throw new Error("Email ownership changed; create a new claim");
    const event = await ctx.db.get(email.eventId);
    if (!event || event.status === "completed" || event.status === "cancelled") throw new Error("Notification actions are locked for completed or cancelled events");
  },
});

export const recordEventRegistrationEmailSuccess = mutation({
  args: { adminSecret: v.optional(v.string()),
    emailId: v.id("eventRegistrationEmails"),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const email = await ctx.db.get(args.emailId);
    if (!email || email.protocol === "v2") return;
    await ctx.db.patch(args.emailId, {
      sentAt: Date.now(),
      error: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const recordEventRegistrationEmailFailure = mutation({
  args: { adminSecret: v.optional(v.string()),
    emailId: v.id("eventRegistrationEmails"),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const email = await ctx.db.get(args.emailId);
    if (!email || email.protocol === "v2") return;
    await ctx.db.patch(args.emailId, {
      sentAt: undefined,
      error: args.error,
      updatedAt: Date.now(),
    });
  },
});

export const backfillApril2026 = mutation({ args: {  }, handler: async () => { throw new Error("Legacy cross-event migration is retired; no data changed"); } });

export const verifyEventBackfill = query({
  args: { adminSecret: v.optional(v.string()) },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const aprilEvent = await ctx.db
      .query("events")
      .withIndex("by_eventCode", (q) => q.eq("eventCode", "apr26"))
      .first();
    const manualEvent = await ctx.db
      .query("events")
      .withIndex("by_eventCode", (q) => q.eq("eventCode", "manual-admin"))
      .first();
    const interests = await ctx.db.query("interests").take(1000);
    const approvedRegistrations = await ctx.db
      .query("registrations")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .take(1000);

    let approvedMissingAprilAttendance = 0;
    if (aprilEvent) {
      for (const registration of approvedRegistrations) {
        const row = await enrollmentForEvent(ctx, aprilEvent._id, registration._id);
        if (!row || row.registrationStatus !== "approved" || row.attendanceStatus !== "attended") {
          approvedMissingAprilAttendance += 1;
        }
      }
    } else {
      approvedMissingAprilAttendance = approvedRegistrations.length;
    }

    return {
      aprilEventExists: Boolean(aprilEvent),
      manualEventExists: Boolean(manualEvent),
      interestsChecked: interests.length,
      interestsMissingEventId: interests.filter((interest) => !interest.eventId).length,
      approvedRegistrationsChecked: approvedRegistrations.length,
      approvedMissingAprilAttendance,
      readyToRequireInterestEventId:
        Boolean(aprilEvent) &&
        Boolean(manualEvent) &&
        interests.every((interest) => Boolean(interest.eventId)) &&
        approvedMissingAprilAttendance === 0,
    };
  },
});

/** Profiles discovery never counts or loads event rosters. */
export const profileFilterCatalog = query({
  args: { adminSecret: v.optional(v.string()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const result = await ctx.db.query("events").withIndex("by_startsAt").order("desc")
      .paginate({ ...args.paginationOpts, numItems: Math.min(100, args.paginationOpts.numItems) });
    return { ...result, page: result.page.map(({ _id, title, startsAt }) => ({ _id, title, startsAt })) };
  },
});
/** All persisted relationships; no profile PII, attendance predicate or legacy waitlist. */
export const profileFilterMembership = query({
  args: { adminSecret: v.optional(v.string()), eventId: v.id("events"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const result = await ctx.db.query("eventRegistrations").withIndex("by_eventId", q => q.eq("eventId", args.eventId))
      .paginate({ ...args.paginationOpts, numItems: Math.min(100, args.paginationOpts.numItems) });
    return { ...result, page: result.page.filter(isCurrentEnrollment).map(row => ({ registrationId: enrollmentRegistrationId(row), registrationStatus: row.registrationStatus })) };
  },
});

/** Requires verified provider outcome AND termination of the original sender. */
export const reconcileSensitiveEventSend = mutation({
 args:{adminSecret:v.string(),key:v.string(),token:v.string(),outcome:v.union(v.literal("accepted"),v.literal("not_accepted")),evidence:v.string(),senderTerminated:v.boolean()},
 handler:async(ctx,args)=>{
  requireAdmin(args.adminSecret);
  if(!args.senderTerminated || !args.evidence.trim()) throw new Error("Verified provider outcome and terminated sender evidence required");
  const guard=await ctx.db.query("eventSensitiveSends").withIndex("by_key",q=>q.eq("key",args.key)).unique();
  if(!guard || guard.token!==args.token) throw new Error("Sensitive send attempt is no longer current");
  const sentAt=args.outcome==="accepted"?Date.now():undefined;
  const error=sentAt?undefined:"Provider confirmed not accepted; safe to retry";
  if(args.key.startsWith("event-registration-received/")) {
   const delivery=await ctx.db.query("receiptDeliveries").withIndex("by_key",q=>q.eq("key",args.key)).unique();
   if(!delivery || delivery.token!==args.token) throw new Error("Receipt attempt mismatch");
   await ctx.db.patch(delivery._id,{token:"reconciled/"+args.token,leaseUntil:0,sentAt,error,firstAttemptAt:sentAt?delivery.firstAttemptAt:Date.now()});
   const rowId=ctx.db.normalizeId("eventRegistrations",args.key.split("/")[1]);
   const row=rowId?await ctx.db.get(rowId):null;
   if(row && args.key==="event-registration-received/"+row._id+"/"+(row.receiptAttempt??0)) await ctx.db.patch(row._id,{registrationReceivedEmailSentAt:sentAt,registrationReceivedEmailError:error});
  } else {
   const id=ctx.db.normalizeId("eventRegistrationEmails",args.key);
   const email=id?await ctx.db.get(id):null;
   if(!email || email.attemptToken!==args.token) throw new Error("Notification attempt mismatch");
   await ctx.db.patch(email._id,{attemptToken:"reconciled/"+args.token,claimUntil:0,sentAt,error,updatedAt:Date.now()});
  }
  await ctx.db.insert("eventSendReconciliations",{key:args.key,token:args.token,outcome:args.outcome,evidence:args.evidence,reconciledAt:Date.now()});
  await ctx.db.delete(guard._id);
 }
});

/** Access-only compare-and-set: stale reviews never overwrite another admin's audience. */
export const confirmAudience = mutation({
  args: { adminSecret: v.string(), eventId: v.id("events"), visibility: v.union(v.literal("default"), v.literal("selected")), selectedApplicantIds: v.array(v.id("registrations")), expectedVisibility: v.union(v.literal("default"), v.literal("selected")), expectedSelectedApplicantIds: v.array(v.id("registrations")) },
  handler: async (ctx, args) => {
    requireEventAdmin(args.adminSecret);
    const event = await ctx.db.get(args.eventId);
    if (!event) throw new Error("Event not found");
    const canonical = (ids: Id<"registrations">[]) => JSON.stringify([...new Set(ids)].sort());
    if ((event.visibility ?? "default") !== args.expectedVisibility || canonical(event.selectedApplicantIds ?? []) !== canonical(args.expectedSelectedApplicantIds)) throw new Error("Audience changed while you were reviewing. Cancel pending changes and review the current audience.");
    await validateAudience(ctx, args.selectedApplicantIds);
    const ids = args.visibility === "selected" ? args.selectedApplicantIds : [];
    await requireAudienceSendExclusion(ctx, event, args.visibility, ids);
    await ctx.db.patch(event._id, { visibility: args.visibility, selectedApplicantIds: ids, publicEventNumber: await ensureEventNumber(ctx, event), updatedAt: Date.now() });
    // Intentionally no enrollment, queue promotion, scheduling, or email ledger writes.
    return { visibility: args.visibility, selectedApplicantIds: ids };
  },
});
