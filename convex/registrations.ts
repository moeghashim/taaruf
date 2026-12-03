import { providerPayloadHash } from "./providerPayloadHash";
import { transition as approvalWelcomeTransition } from "./approvalWelcomeNotice";
import { enrollmentForEvent } from "./eventEnrollmentIdentity";
import { assertNotSecurityRetired, assertContactsNotRetired } from "./registrationSecurity";
import { transition as rejectionNoticeTransition } from "./profileRejectionNotice";
import { requireEventMessagingEligibility } from "./eventMessagingEligibility";
import { currentAge, ownerDateOfBirth, saveDateOfBirth, withCurrentAge } from "./birthdays";
import { validateDateOfBirth } from "./age";
import { capabilityAllowed, profileCapabilityAllowed } from "./capabilitySecurity";
import { assertImageOwnership, claimSignupImages } from "./imageAuthorization";
import { requireAdmin, withoutCapabilities } from "./adminAuthorization";
import { registrationStatusForCapacity, promoteWaitlist } from "./eventCapacity";
import { isEducation, validateEducationUpdate } from "../src/lib/education";
// INVARIANT (see AGENTS.md): `registrations.publicApplicantNumber` is the
// permanent public identifier. Once assigned it is never patched and never
// re-used, not even after deleteRegistration. The `create` mutation and the
// one-time backfill are the only production code paths that write the field.

import { hijabResponse } from "./hijab";
import { mutation, query } from "./guardedServer";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { deriveEligibilityStatus, getEventByCode } from "./eventRules";
import { createApplicantInterestWithRules } from "./interestRules";
import { buildRegistrationNumberMaps } from "./registrationNumbers";

const prayerCommitment = v.union(
  v.literal("sometimes"),
  v.literal("strive_five"),
  v.literal("always_five"),
  v.literal("five_and_sunnah")
);
const photoSharingPermission = v.union(
  v.literal("yes"),
  v.literal("no")
);
const searchStatus = v.union(v.literal("active"), v.literal("paused"), v.literal("inactive"));

function normalizeInterestSubmissionNumbers(values?: number[]) {
  return [...new Set((values || []).filter((value) => Number.isInteger(value) && value > 0))].slice(0, 3);
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? digits : "";
}

function normalizeName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const APPLICANT_NUMBER_HWM_KEY = "applicantNumberHighWaterMark";
const PUBLIC_APPLICANT_NUMBER_HWM_KEY = "publicApplicantNumberHighWaterMark";

// INVARIANT (see AGENTS.md): applicant numbers are permanent. Once assigned
// they are never patched and never re-used, even if the underlying
// registration is deleted. A monotonic high-water-mark in `settings` (key
// `applicantNumberHighWaterMark`) keeps the counter from rolling backward on
// delete. Live registrations are still scanned defensively to recover from
// any out-of-band insert that didn't go through this helper, and the chosen
// number is asserted unused via the `by_applicantNumber` index before we
// hand it back — so any future bug that lets the counter drift cannot
// silently produce a duplicate.
async function nextApplicantNumber(ctx: MutationCtx) {
  const hwmRow = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", APPLICANT_NUMBER_HWM_KEY))
    .first();
  const persistedHwm = hwmRow ? Number.parseInt(hwmRow.value, 10) : 0;

  let liveMax = 0;
  for await (const registration of ctx.db.query("registrations")) {
    if (
      typeof registration.applicantNumber === "number" &&
      Number.isInteger(registration.applicantNumber) &&
      registration.applicantNumber > liveMax
    ) {
      liveMax = registration.applicantNumber;
    }
  }

  const previousHwm = Math.max(Number.isFinite(persistedHwm) ? persistedHwm : 0, liveMax);
  const nextNumber = previousHwm + 1;

  const collision = await ctx.db
    .query("registrations")
    .withIndex("by_applicantNumber", (q) => q.eq("applicantNumber", nextNumber))
    .first();
  if (collision) {
    throw new Error(
      `Applicant number invariant violated: number ${nextNumber} is already assigned (registration ${collision._id}). Refusing to reuse.`
    );
  }

  if (hwmRow) {
    await ctx.db.patch(hwmRow._id, { value: String(nextNumber) });
  } else {
    await ctx.db.insert("settings", {
      key: APPLICANT_NUMBER_HWM_KEY,
      value: String(nextNumber),
    });
  }

  return nextNumber;
}

// INVARIANT: public applicant numbers are the human-facing identifiers used
// in admin, applicant dashboards, interest submission, and exports. They are
// backed by their own monotonic high-water-mark and must never be reused after
// deleteRegistration.
async function nextPublicApplicantNumber(ctx: MutationCtx) {
  const hwmRow = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", PUBLIC_APPLICANT_NUMBER_HWM_KEY))
    .first();
  const persistedHwm = hwmRow ? Number.parseInt(hwmRow.value, 10) : 0;

  let liveMax = 0;
  let liveCount = 0;
  for await (const registration of ctx.db.query("registrations")) {
    liveCount += 1;
    if (
      typeof registration.publicApplicantNumber === "number" &&
      Number.isInteger(registration.publicApplicantNumber) &&
      registration.publicApplicantNumber > liveMax
    ) {
      liveMax = registration.publicApplicantNumber;
    }
  }

  const previousHwm = Math.max(Number.isFinite(persistedHwm) ? persistedHwm : 0, liveMax, liveCount);
  const nextNumber = previousHwm + 1;

  const collision = await ctx.db
    .query("registrations")
    .withIndex("by_publicApplicantNumber", (q) => q.eq("publicApplicantNumber", nextNumber))
    .first();
  if (collision) {
    throw new Error(
      `Public applicant number invariant violated: number ${nextNumber} is already assigned (registration ${collision._id}). Refusing to reuse.`
    );
  }

  if (hwmRow) {
    await ctx.db.patch(hwmRow._id, { value: String(nextNumber) });
  } else {
    await ctx.db.insert("settings", {
      key: PUBLIC_APPLICANT_NUMBER_HWM_KEY,
      value: String(nextNumber),
    });
  }

  return nextNumber;
}

async function findExistingParticipantProfile(
  ctx: MutationCtx,
  args: {
    name: string;
    age: number;
    gender: "male" | "female";
    email: string;
    phone: string;
  },
  useSecondaryIdentifiers: boolean
) {
  const emailCanonical = normalizeEmail(args.email);
  const phoneCanonical = normalizePhone(args.phone);
  const nameCanonical = normalizeName(args.name);

  if (emailCanonical) {
    const byCanonicalEmail = await ctx.db
      .query("registrations")
      .withIndex("by_emailCanonical", (q) => q.eq("emailCanonical", emailCanonical))
      .first();
    if (byCanonicalEmail) return byCanonicalEmail;

    const legacyEmailMatch = (await ctx.db.query("registrations").take(1000)).find(
      (registration) => normalizeEmail(registration.email) === emailCanonical
    );
    if (legacyEmailMatch) return legacyEmailMatch;
  }

  if (!useSecondaryIdentifiers) return null;

  if (phoneCanonical) {
    const byCanonicalPhone = await ctx.db
      .query("registrations")
      .withIndex("by_phoneCanonical", (q) => q.eq("phoneCanonical", phoneCanonical))
      .first();
    if (byCanonicalPhone) return byCanonicalPhone;

    const legacyPhoneMatch = (await ctx.db.query("registrations").take(1000)).find(
      (registration) => normalizePhone(registration.phone) === phoneCanonical
    );
    if (legacyPhoneMatch) return legacyPhoneMatch;
  }

  if (nameCanonical) {
    const nameMatches = (await Promise.all((await ctx.db
      .query("registrations")
      .withIndex("by_nameCanonical", (q) => q.eq("nameCanonical", nameCanonical))
      .take(10)).map(registration => withCurrentAge(ctx, registration))))
      .filter((registration) => registration.gender === args.gender && registration.age === args.age);
    if (nameMatches.length === 1) return nameMatches[0];

    const legacyNameMatches = (await Promise.all((await ctx.db.query("registrations").take(1000)).map(registration => withCurrentAge(ctx, registration)))).filter(
      (registration) =>
        normalizeName(registration.name) === nameCanonical &&
        registration.gender === args.gender &&
        registration.age === args.age
    );
    if (legacyNameMatches.length === 1) return legacyNameMatches[0];
  }

  return null;
}

async function createOrRestoreEventRegistration(
  ctx: MutationCtx,
  args: {
    event: Doc<"events">;
    registration: Doc<"registrations">;
    now: number;
  }
) {
  requireEventMessagingEligibility(args.registration);
  if (
    typeof args.registration.publicApplicantNumber !== "number" &&
    typeof args.registration.applicantNumber !== "number"
  ) {
    throw new Error("Existing profile is missing a profile number. Please contact admin before registering for this event.");
  }

  const existing = await enrollmentForEvent(ctx, args.event._id, args.registration._id);
  if (existing && !["withdrawn", "rejected"].includes(existing.registrationStatus)) {
    throw new Error("This applicant is already registered for this event.");
  }

  await promoteWaitlist(ctx, args.event._id, args.registration.gender);
  const registrationStatus = await registrationStatusForCapacity(ctx, args.event, args.registration.gender);
  const payload = {
    eventId: args.event._id,
    registrationId: args.registration._id,
    gender: args.registration.gender,
    registrationStatus,
    waitlistedAt: registrationStatus === "waitlisted" ? args.now : undefined,
    approvedAt: undefined,
    confirmationStatus: "confirmed" as const,
    attendanceStatus: "not_checked_in" as const,
    eligibilityStatus: deriveEligibilityStatus(args.registration),
    confirmedAt: args.now,
    confirmationRequestedAt: undefined,
    confirmationExpiresAt: undefined,
    cancelledAt: undefined,
    rejectedAt: undefined,
    receiptAttempt: (existing?.receiptAttempt ?? 0) + 1,
    registrationReceivedEmailSentAt: undefined,
    registrationReceivedEmailError: undefined,
    createdAt: existing?.createdAt ?? args.now,
    updatedAt: args.now,
  };

  if (existing) {
    await ctx.db.patch(existing._id, { ...payload, registrationId: existing.registrationId });
    return existing._id;
  }

  return await ctx.db.insert("eventRegistrations", payload);
}

async function validatePublicEventRegistration(ctx: MutationCtx, eventCode: string) {
  const event = await getEventByCode(ctx, eventCode.trim());
  if (!event) throw new Error("Event not found");
  if (event.status !== "scheduled") throw new Error("Event registration is not open");

  const now = Date.now();
  if (event.registrationOpensAt && event.registrationOpensAt > now) {
    throw new Error("Event registration is not open yet");
  }
  if (event.registrationClosesAt && event.registrationClosesAt < now) {
    throw new Error("Event registration is closed");
  }

  return event;
}

async function syncSubmittedInterestNumbers(
  ctx: MutationCtx,
  registrationId: Id<"registrations">,
  interestSubmissionNumbers?: number[]
) {
  const normalizedNumbers = normalizeInterestSubmissionNumbers(interestSubmissionNumbers);
  if (!normalizedNumbers.length) return;

  const registration = await ctx.db.get(registrationId);
  if (!registration) {
    throw new Error("Registration not found");
  }

  const { registrations, byNumber: registrationNumberMap } = buildRegistrationNumberMaps(
    await ctx.db.query("registrations").take(1000)
  );

  const targetIds = new Set<string>();

  for (const submittedNumber of normalizedNumbers) {
    const target = registrationNumberMap.get(submittedNumber);
    if (target) {
      targetIds.add(String(target._id));
    }
  }

  if (!targetIds.size) return;

  for (const targetId of targetIds) {
    if (String(registration._id) === targetId) continue;

    const targetRegistration = registrations.find((candidate) => String(candidate._id) === targetId);
    if (!targetRegistration) continue;
    if (registration.gender === targetRegistration.gender) continue;

    try {
      await createApplicantInterestWithRules(ctx, {
        fromRegistrationId: registration._id,
        toRegistrationId: targetRegistration._id,
        source: "platform_submission",
        notes: `Submitted via profile update: ${normalizedNumbers.join(", ")}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        !message.startsWith("An open interest already exists") &&
        !message.startsWith("Applicant must have attended an event")
      ) {
        throw error;
      }
    }
  }
}

function hasCompletedProfile(args: Pick<
  Doc<"registrations">,
  | "ethnicity"
  | "imageStorageIds"
  | "prayerCommitment"
  | "hijabResponse"
  | "spouseRequirement1"
  | "spouseRequirement2"
  | "spouseRequirement3"
  | "shareableBio"
  | "photoSharingPermission"
>) {
  return Boolean(
    args.ethnicity?.trim() &&
    args.imageStorageIds?.length &&
    args.prayerCommitment &&
    args.hijabResponse &&
    args.spouseRequirement1?.trim() &&
    args.spouseRequirement2?.trim() &&
    args.spouseRequirement3?.trim() &&
    args.shareableBio?.trim() &&
    args.photoSharingPermission
  );
}

function legacyLookingForText(args: {
  spouseRequirement1: string;
  spouseRequirement2: string;
  spouseRequirement3: string;
}) {
  return [args.spouseRequirement1, args.spouseRequirement2, args.spouseRequirement3]
    .map((requirement) => requirement.trim())
    .filter(Boolean)
    .join(", ");
}

export const create = mutation({
  args: { adminSecret: v.optional(v.string()),
    checkoutIntentId: v.optional(v.id("outboundExecutions")),
    signupCapabilityHash: v.optional(v.string()),
    backgroundMatchmakingOptIn: v.optional(v.boolean()),
    name: v.string(),
    age: v.optional(v.number()),
    dateOfBirth: v.optional(v.string()),
    gender: v.union(v.literal("male"), v.literal("female")),
    maritalStatus: v.string(),
    education: v.string(),
    job: v.string(),
    email: v.string(),
    phone: v.string(),
    describeYourself: v.optional(v.string()),
    lookingFor: v.optional(v.string()),
    backgroundCheck: v.optional(v.string()),
    stripeSessionId: v.optional(v.string()),
    paymentStatus: v.optional(
      v.union(v.literal("pending"), v.literal("paid"), v.literal("failed"))
    ),
    status: v.optional(v.union(v.literal("pending"), v.literal("waitlisted"))),
    profileAccessToken: v.optional(v.string()),
    ethnicity: v.optional(v.string()),
    imageStorageIds: v.optional(v.array(v.id("_storage"))),
    prayerCommitment: v.optional(prayerCommitment),
    hijabResponse: v.optional(hijabResponse),
    spouseRequirement1: v.optional(v.string()),
    spouseRequirement2: v.optional(v.string()),
    spouseRequirement3: v.optional(v.string()),
    shareableBio: v.optional(v.string()),
    photoSharingPermission: v.optional(photoSharingPermission),
    interestSubmission: v.optional(v.string()),
    interestSubmissionNumbers: v.optional(v.array(v.number())),
    eventCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    // A consumed intent cannot be reused after erasure, even when contact PII is gone.
    const { adminSecret: _secret, checkoutIntentId, stripeSessionId, ...checkoutPayload } = args;
    void _secret;
    const checkoutHash = providerPayloadHash(Object.fromEntries(Object.entries(checkoutPayload).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b))));
    if (stripeSessionId) {
      if (!checkoutIntentId) throw Error("Checkout intent proof required");
      const prior = await ctx.db.query("checkoutLinks").withIndex("by_session",q=>q.eq("stripeSessionId",stripeSessionId)).unique();
      if (prior) {
        if(prior.checkoutIntentId!==checkoutIntentId || prior.checkoutPayloadHash!==checkoutHash) throw Error("Checkout replay mismatch");
        const owner=await ctx.db.get(prior.registrationId);
        if(!owner || await ctx.db.query("deletedApplicants").withIndex("by_registrationId",q=>q.eq("registrationId",prior.registrationId)).first()) throw Error("Checkout target unavailable");
        assertNotSecurityRetired(owner);
        return owner._id;
      }
      const intent=await ctx.db.get(checkoutIntentId);
      if(!intent || intent.family!=="stripe-checkout" || intent.payloadHash!==checkoutHash) throw Error("Checkout intent unavailable or payload mismatch");
      for(const id of intent.registrationIds??[]) {
        const owner=await ctx.db.get(id);
        if(!owner || await ctx.db.query("deletedApplicants").withIndex("by_registrationId",q=>q.eq("registrationId",id)).first()) throw Error("Checkout target unavailable");
        assertNotSecurityRetired(owner);
      }
    } else if(checkoutIntentId) throw Error("Checkout session proof required");
    const completeCheckout = async () => {
      if(!checkoutIntentId || !stripeSessionId) return;
      const link=await ctx.db.query("checkoutLinks").withIndex("by_session",q=>q.eq("stripeSessionId",stripeSessionId)).unique();
      if(!link) throw Error("Checkout link required");
      await ctx.db.patch(link._id,{checkoutIntentId,checkoutPayloadHash:checkoutHash});
      // Only the atomic successful create/link transaction resolves this reservation.
      await ctx.db.delete(checkoutIntentId);
    };
    const now = Date.now();
    await assertImageOwnership(ctx, undefined, args.imageStorageIds ?? [], args.signupCapabilityHash);
    // "College" was accepted by older clients/imports; retain that legacy input.
    if (!isEducation(args.education) && args.education !== "College") {
      throw new Error("Invalid education level");
    }
    const age = args.dateOfBirth !== undefined ? validateDateOfBirth(args.dateOfBirth) : args.age;
    if (age === undefined || !Number.isInteger(age) || age < 18 || age > 99) throw new Error("Age must be between 18 and 99");
    const profileCompleted = hasCompletedProfile(args);
    const event = args.eventCode ? await validatePublicEventRegistration(ctx, args.eventCode) : null;

    const emailCanonical = normalizeEmail(args.email);
    const phoneCanonical = normalizePhone(args.phone);
    const nameCanonical = normalizeName(args.name);
    await assertContactsNotRetired(ctx, args.email, args.phone);
    const existingProfile = await findExistingParticipantProfile(ctx, { ...args, age }, Boolean(event));
    assertNotSecurityRetired(existingProfile);
    if (existingProfile?.archivedAt != null) throw new Error("This profile is archived. Contact the team before registering again.");
    if (existingProfile && !event) {
      throw new Error("An applicant is already registered with this email.");
    }
    if (existingProfile && event) {
      await ctx.db.patch(existingProfile._id, {
        emailCanonical: normalizeEmail(existingProfile.email),
        phoneCanonical: normalizePhone(existingProfile.phone) || undefined,
        nameCanonical: normalizeName(existingProfile.name),
        stripeSessionId: args.stripeSessionId,
        paymentStatus: existingProfile.paymentStatus === "paid" ? "paid" : args.paymentStatus ?? "pending",
      });
      const eventRegistrationId = await createOrRestoreEventRegistration(ctx, { event, registration: existingProfile, now });
      await linkCheckout(ctx, args.stripeSessionId, existingProfile._id, eventRegistrationId);
      await completeCheckout();
      return existingProfile._id;
    }

    const registrationId = await ctx.db.insert("registrations", {
      applicantNumber: await nextApplicantNumber(ctx),
      publicApplicantNumber: await nextPublicApplicantNumber(ctx),
      // Signup consent belongs only to a newly inserted profile. Never apply it
      // in the existing-profile/event-registration branch above.
      backgroundMatchmakingOptIn: args.backgroundMatchmakingOptIn === true,
      backgroundMatchmakingConsentUpdatedAt: args.backgroundMatchmakingOptIn === undefined ? undefined : now,
      name: args.name.trim(),
      age,
      gender: args.gender,
      maritalStatus: args.maritalStatus,
      education: args.education,
      job: args.job,
      email: emailCanonical,
      emailCanonical,
      phone: args.phone.trim(),
      phoneCanonical: phoneCanonical || undefined,
      nameCanonical,
      describeYourself: args.describeYourself,
      lookingFor: args.lookingFor,
      backgroundCheck: args.backgroundCheck,
      stripeSessionId: args.stripeSessionId,
      paymentStatus: args.paymentStatus ?? "pending",
      status: "pending",
      searchStatus: "active",
      createdAt: now,
      profileAccessToken: args.profileAccessToken,
      profileAccessTokenIssuedAt: args.profileAccessToken ? Date.now() : undefined,
      profileCompletionStatus: profileCompleted ? "completed" : "not_started",
      profileCompletedAt: profileCompleted ? now : undefined,
      profileLastUpdatedAt: profileCompleted ? now : undefined,
      ethnicity: args.ethnicity,
      imageStorageIds: args.imageStorageIds,
      prayerCommitment: args.prayerCommitment,
      hijabResponse: args.hijabResponse,
      spouseRequirement1: args.spouseRequirement1,
      spouseRequirement2: args.spouseRequirement2,
      spouseRequirement3: args.spouseRequirement3,
      shareableBio: args.shareableBio,
      photoSharingPermission: args.photoSharingPermission,
      interestSubmission: args.interestSubmission?.trim() || undefined,
      interestSubmissionNumbers: normalizeInterestSubmissionNumbers(args.interestSubmissionNumbers),
    });

    await saveDateOfBirth(ctx, registrationId, args.dateOfBirth);
    await claimSignupImages(ctx, registrationId, args.imageStorageIds ?? []);

    if (event) {
      const registration = await ctx.db.get(registrationId);
      if (!registration) throw new Error("Registration not found after creation");
      const eventRegistrationId = await createOrRestoreEventRegistration(ctx, { event, registration, now });
      await linkCheckout(ctx, args.stripeSessionId, registrationId, eventRegistrationId);
    }

    if (!event) await linkCheckout(ctx, args.stripeSessionId, registrationId);
    await completeCheckout();
    return registrationId;
  },
});

export const getAll = query({
  args: { adminSecret: v.optional(v.string()),},
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const registrations = await ctx.db.query("registrations").collect();

    return withoutCapabilities(await Promise.all(
      registrations.map(async (registration) => {
        const imageStorageIds = registration.imageStorageIds || [];
        const imageUrls = await Promise.all(
          imageStorageIds.map(async (storageId) => ({
            storageId,
            url: await ctx.storage.getUrl(storageId),
          }))
        );
        const images = imageUrls.filter((image): image is { storageId: typeof image.storageId; url: string } =>
          Boolean(image.url)
        );

        return {
          ...registration,
          age: await currentAge(ctx, registration),
          imageUrls: images.map((image) => image.url),
          images,
        };
      })
    ));
  },
});

export const getStats = query({
  args: {},
  handler: async (ctx) => {
    const allRegistrations = await ctx.db.query("registrations").collect();
    const nonRejected = allRegistrations.filter((r) => r.status !== "rejected");

    return {
      maleCount: nonRejected.filter((r) => r.gender === "male").length,
      femaleCount: nonRejected.filter((r) => r.gender === "female").length,
      maleLimit: 1000,
      femaleLimit: 1000,
    };
  },
});

// Compatibility for older deployed admin bundles. Original registration waitlist
// is retired. Reject old writes rather than silently changing legacy records.
export const updateStatus = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("registrations"),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("waitlisted")
    ),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    if (args.status === "waitlisted") throw new Error("Global profile waitlisting is retired; use an event registration");
    const previous = await ctx.db.get(args.id);
    if (!previous) throw new Error("Profile not found");
    if (previous.archivedAt != null) throw new Error("Profile is archived");
    await rejectionNoticeTransition(ctx, previous, args.status);
    await approvalWelcomeTransition(ctx, previous, args.status);
    await ctx.db.patch(args.id, { status: args.status });
    return args.id;
  },
});

export const updateSearchStatus = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("registrations"),
    searchStatus,
    searchStatusNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const registration = await ctx.db.get(args.id);
    if (registration?.archivedAt != null) throw new Error("Profile is archived");
    await ctx.db.patch(args.id, {
      searchStatus: args.searchStatus,
      searchStatusNote: args.searchStatusNote,
    });
    return args.id;
  },
});

async function issueProfileAccessToken(ctx: MutationCtx, id: Id<"registrations">, token: string, recoveryOnly = false) {
  const previous = await ctx.db.get(id);
  assertNotSecurityRetired(previous);
  if (previous?.archivedAt !== undefined && !recoveryOnly) throw new Error("Profile is archived");
  const issuedAt = Date.now();
  if (!previous || previous.profileAccessToken === token || await ctx.db.query("registrations").withIndex("by_profileAccessToken", q => q.eq("profileAccessToken", token)).first()) throw new Error("Use a fresh profile token");
  if (!await capabilityAllowed(ctx, issuedAt)) throw new Error("Profile token issuance unavailable");
  await ctx.db.patch(id, {
    profileAccessToken: token,
    profileAccessTokenIssuedAt: issuedAt,
    ...(recoveryOnly ? {} : { profileCompletionStatus: "in_progress" as const, profileUpdateRequestedAt: issuedAt }),
  });
  return id;
}

export const setProfileAccessToken = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("registrations"),
    token: v.string(),
    recoveryOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    return issueProfileAccessToken(ctx, args.id, args.token, args.recoveryOnly);
  },
});

export const ensureProfileAccessToken = mutation({
  args: { adminSecret: v.optional(v.string()), id: v.id("registrations"), token: v.string(), expectedEmail: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const registration = await ctx.db.get(args.id);
    if (!registration) throw new Error("Registration not found");
    if (registration.email !== args.expectedEmail) throw new Error("Email changed; refresh the profile");
    if (registration.profileAccessToken && await profileCapabilityAllowed(ctx, registration)) return registration.profileAccessToken;
    await issueProfileAccessToken(ctx, args.id, args.token, true);
    return args.token;
  },
});

export const markProfileUpdateEmailSent = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("registrations"),
    sent: v.boolean(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    await ctx.db.patch(args.id, {
      profileUpdateRequestedAt: Date.now(),
      profileUpdateEmailSent: args.sent,
      profileUpdateEmailSentAt: args.sent ? Date.now() : undefined,
      profileUpdateEmailError: args.error,
      profileCompletionStatus: args.sent ? "in_progress" : undefined,
    });
    return args.id;
  },
});

export const generateImageUploadUrl = mutation({
  args: { adminSecret: v.optional(v.string()) },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    void ctx;
    throw new Error("Direct upload URLs retired; use /api/photos/upload");
  },
});

export const getImageUrls = query({
  args: { adminSecret: v.optional(v.string()),
    storageIds: v.array(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    return await Promise.all(
      args.storageIds.map(async (storageId) => ({
        storageId,
        url: await ctx.storage.getUrl(storageId),
      }))
    );
  },
});

export const getById = query({
  args: { adminSecret: v.optional(v.string()), id: v.id("registrations") },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    return await withCurrentAge(ctx, await ctx.db.get(args.id));
  },
});

export const getByProfileAccessToken = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const registration = await ctx.db
      .query("registrations")
      .withIndex("by_profileAccessToken", (q) => q.eq("profileAccessToken", args.token))
      .first();
    if (!registration || !(await profileCapabilityAllowed(ctx, registration))) return null;
    const { name, gender, email, education, ethnicity, imageStorageIds, prayerCommitment, hijabResponse,
      spouseRequirement1, spouseRequirement2, spouseRequirement3, shareableBio, photoSharingPermission,
      interestSubmission, interestSubmissionNumbers, applicantNotesToAdmin, profileCompletionStatus } = registration;
    const images = (await Promise.all((imageStorageIds ?? []).map(async storageId => ({ storageId, url: await ctx.storage.getUrl(storageId) })))).filter((image): image is { storageId: typeof image.storageId; url: string } => image.url !== null);
    return { age: await currentAge(ctx, registration), dateOfBirth: await ownerDateOfBirth(ctx, registration._id), images, name, gender, email, education, ethnicity, imageStorageIds, prayerCommitment, hijabResponse,
      spouseRequirement1, spouseRequirement2, spouseRequirement3, shareableBio, photoSharingPermission,
      interestSubmission, interestSubmissionNumbers, applicantNotesToAdmin, profileCompletionStatus };
  },
});

export const updateProfile = mutation({
  args: {
    token: v.string(),
    dateOfBirth: v.optional(v.string()),
    education: v.optional(v.string()),
    ethnicity: v.string(),
    imageStorageIds: v.array(v.id("_storage")),
    prayerCommitment,
    hijabResponse,
    spouseRequirement1: v.string(),
    spouseRequirement2: v.string(),
    spouseRequirement3: v.string(),
    shareableBio: v.string(),
    photoSharingPermission,
    interestSubmission: v.optional(v.string()),
    interestSubmissionNumbers: v.optional(v.array(v.number())),
    applicantNotesToAdmin: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const registration = await ctx.db
      .query("registrations")
      .withIndex("by_profileAccessToken", (q) => q.eq("profileAccessToken", args.token))
      .first();

    if (!registration || !(await profileCapabilityAllowed(ctx, registration))) {
      throw new Error("Profile not found");
    }

    await assertImageOwnership(ctx, registration._id, args.imageStorageIds);
    await saveDateOfBirth(ctx, registration._id, args.dateOfBirth);
    validateEducationUpdate(args.education, registration.education);
    if (registration.archivedAt != null) throw new Error("Profile is archived");
    if (!args.ethnicity.trim()) throw new Error("Ethnicity is required");
    if (args.imageStorageIds.length < 1 || args.imageStorageIds.length > 3) {
      throw new Error("Profile must include between 1 and 3 images");
    }
    if (!args.spouseRequirement1.trim() || !args.spouseRequirement2.trim() || !args.spouseRequirement3.trim()) {
      throw new Error("All three spouse requirements are required");
    }
    if (!args.shareableBio.trim()) {
      throw new Error("Basic bio is required");
    }

    const now = Date.now();

    const normalizedInterestSubmissionNumbers = normalizeInterestSubmissionNumbers(args.interestSubmissionNumbers);
    const shareableBio = args.shareableBio.trim();
    const lookingFor = legacyLookingForText(args);
    await ctx.db.patch(registration._id, {
      ...(args.education !== undefined ? { education: args.education } : {}),
      ethnicity: args.ethnicity.trim(),
      imageStorageIds: args.imageStorageIds,
      prayerCommitment: args.prayerCommitment,
      hijabResponse: args.hijabResponse,
      spouseRequirement1: args.spouseRequirement1.trim(),
      spouseRequirement2: args.spouseRequirement2.trim(),
      spouseRequirement3: args.spouseRequirement3.trim(),
      shareableBio,
      describeYourself: shareableBio,
      lookingFor,
      photoSharingPermission: args.photoSharingPermission,
      interestSubmission: normalizedInterestSubmissionNumbers.length
        ? normalizedInterestSubmissionNumbers.join(", ")
        : args.interestSubmission?.trim() || undefined,
      interestSubmissionNumbers: normalizedInterestSubmissionNumbers,
      applicantNotesToAdmin: args.applicantNotesToAdmin?.trim() || undefined,
      profileCompletionStatus: "completed",
      profileCompletedAt: registration.profileCompletedAt ?? now,
      profileLastUpdatedAt: now,
    });

    await syncSubmittedInterestNumbers(ctx, registration._id, normalizedInterestSubmissionNumbers);

    return registration._id;
  },
});

export const updatePaymentStatus = mutation({
  args: { adminSecret: v.optional(v.string()),
    stripeSessionId: v.string(),
    paymentStatus: v.union(v.literal("paid"), v.literal("failed")),
    amountPaid: v.optional(v.number()),
    webhookEventId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const webhookHash=providerPayloadHash([args.stripeSessionId,args.paymentStatus,args.amountPaid ?? null]);
    if (args.webhookEventId) {
      const prior = await ctx.db.query("webhookReceipts").withIndex("by_key", q => q.eq("key", args.webhookEventId!)).unique();
      if (prior) {
        if(prior.payloadHash!==webhookHash) throw Error("Webhook replay payload mismatch or legacy proof unavailable");
        const owner=await ctx.db.get(prior.registrationId);
        const deleted=await ctx.db.query("deletedApplicants").withIndex("by_registrationId",q=>q.eq("registrationId",prior.registrationId)).first();
        if(!owner||deleted) throw Error("Post-erasure webhook target unavailable");
        assertNotSecurityRetired(owner);
        return prior.registrationId;
      }
    }
    const link = await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", args.stripeSessionId)).unique();
    const registration = link ? await ctx.db.get(link.registrationId) : await ctx.db
      .query("registrations")
      .withIndex("by_stripeSessionId", (q) => q.eq("stripeSessionId", args.stripeSessionId))
      .first();

    if (!registration) {
      throw new Error(`Registration not found for session: ${args.stripeSessionId}`);
    }

    if (await ctx.db.query("deletedApplicants").withIndex("by_registrationId",q=>q.eq("registrationId",registration._id)).first()) throw Error("Post-erasure webhook target unavailable");
    if (registration.securityRetiredAt !== undefined || registration.mergedIntoRegistrationId !== undefined) throw new Error("Retired checkout identity");
    if (args.webhookEventId) await ctx.db.insert("webhookReceipts", {key: args.webhookEventId, payloadHash:webhookHash, registrationId: registration._id, createdAt: Date.now()});
    if (args.paymentStatus === "failed" && registration.paymentStatus === "paid") {
      return registration._id;
    }

    await ctx.db.patch(registration._id, {
      paymentStatus: args.paymentStatus,
      amountPaid: args.amountPaid,
    });

    return registration._id;
  },
});

export const getByEmail = query({
  args: { adminSecret: v.optional(v.string()), email: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const trimmed = args.email.trim();
    if (!trimmed) return null;
    const lowercased = normalizeEmail(trimmed);
    const byCanonical = await ctx.db
      .query("registrations")
      .withIndex("by_emailCanonical", (q) => q.eq("emailCanonical", lowercased))
      .first();
    if (byCanonical) return await withCurrentAge(ctx, byCanonical);
    const byTrimmed = await ctx.db
      .query("registrations")
      .withIndex("by_email", (q) => q.eq("email", trimmed))
      .first();
    if (byTrimmed) return await withCurrentAge(ctx, byTrimmed);
    if (lowercased === trimmed) return null;
    return await withCurrentAge(ctx, await ctx.db
      .query("registrations")
      .withIndex("by_email", (q) => q.eq("email", lowercased))
      .first());
  },
});

export const getByStripeSession = query({
  args: { adminSecret: v.optional(v.string()), stripeSessionId: v.string() },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const link = await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", args.stripeSessionId)).unique();
    if (link) return await withCurrentAge(ctx, await ctx.db.get(link.registrationId));
    return await withCurrentAge(ctx, await ctx.db
      .query("registrations")
      .withIndex("by_stripeSessionId", (q) => q.eq("stripeSessionId", args.stripeSessionId))
      .first());
  },
});

export const updateAdminNotes = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("registrations"),
    adminNotes: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    await ctx.db.patch(args.id, {
      adminNotes: args.adminNotes,
    });
    return args.id;
  },
});

export const markEmailSent = mutation({
  args: { adminSecret: v.optional(v.string()),
    stripeSessionId: v.string(),
  },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    const link = await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", args.stripeSessionId)).unique();
    const registration = link ? await ctx.db.get(link.registrationId) : await ctx.db
      .query("registrations")
      .withIndex("by_stripeSessionId", (q) => q.eq("stripeSessionId", args.stripeSessionId))
      .first();

    if (registration) {
      await ctx.db.patch(registration._id, {
        confirmationEmailSent: true,
      });
    }
  },
});

export const deleteRegistration = mutation({
  args: { adminSecret: v.optional(v.string()),
    id: v.id("registrations"),
  },
  // The persisted high-water-mark in settings is intentionally left untouched
  // so the deleted applicant number can never be re-issued to a new registration.
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    assertNotSecurityRetired(await ctx.db.get(args.id));
    throw new Error("Use the permanent deletion preview and typed confirmation flow");
  },
});

export const revokeApproval = mutation({
  args: { id: v.id("registrations"), adminSecret: v.optional(v.string()) },
  handler: async (ctx, args) => {
    requireAdmin(args.adminSecret);
    requireAdmin(args.adminSecret);
    const person = await ctx.db.get(args.id);
    if (!person || person.status !== "approved") throw new Error("Applicant is not approved");
    await ctx.db.patch(args.id, { status: "pending" });
    return args.id;
  },
});

async function linkCheckout(ctx: MutationCtx, stripeSessionId: string | undefined, registrationId: Id<"registrations">, eventRegistrationId?: Id<"eventRegistrations">) {
  if (!stripeSessionId) return;
  const existing = await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", stripeSessionId)).unique();
  if (existing) throw new Error("Checkout session already linked");
  const row = eventRegistrationId ? await ctx.db.get(eventRegistrationId) : null;
  await ctx.db.insert("checkoutLinks", { stripeSessionId, registrationId, eventRegistrationId, receiptAttempt: row?.receiptAttempt, createdAt: Date.now() });
}
export const resolveCheckoutReceipt = query({
  args: { stripeSessionId: v.string(), adminSecret: v.string() },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    return await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", args.stripeSessionId)).unique();
  },
});

export const claimWelcomeReceipt = mutation({
  args: { stripeSessionId: v.string(), adminSecret: v.string(), token: v.string(), profileUrl: v.string(), tokenHash: v.string() },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const link = await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", args.stripeSessionId)).unique();
    if (!link || link.eventRegistrationId) throw new Error("No safe non-event checkout association");
    const registration = await ctx.db.get(link.registrationId);
    if (!registration || registration.paymentStatus !== "paid") throw new Error("Paid registration not found");
    assertNotSecurityRetired(registration);
    if (registration.confirmationEmailSent) return { claimed: false };
    const key = "welcome/" + registration._id;
    const existing = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", key)).unique();
    const now = Date.now();
    if (existing?.sentAt) return { claimed: false };
    if (existing && existing.leaseUntil > now) return { claimed: false, error: "Welcome delivery in progress; retry later" };
    if ((existing && now - existing.firstAttemptAt >= 23 * 3600000) || !await capabilityAllowed(ctx, existing?.firstAttemptAt ?? now)) return { claimed: false, error: "Welcome delivery uncertain; manual reconciliation required" };
    if (existing) await ctx.db.patch(existing._id, { token: args.token, leaseUntil: now + 120000 });
    else {
      await ctx.db.insert("receiptDeliveries", { key, token: args.token, leaseUntil: now + 120000, firstAttemptAt: now, name: registration.name, email: registration.email, profileUrl: args.profileUrl });
      await ctx.db.insert("applicantLoginTokens", { registrationId: registration._id, tokenHash: args.tokenHash, expiresAt: now + 7 * 86400000, createdAt: now });
    }
    return { claimed: true, key, name: existing?.name ?? registration.name, email: existing?.email ?? registration.email, profileUrl: existing?.profileUrl ?? args.profileUrl };
  },
});
export const finishWelcomeReceipt = mutation({
  args: { stripeSessionId: v.string(), adminSecret: v.string(), token: v.string(), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (!process.env.ATTENDANCE_ADMIN_SECRET || args.adminSecret !== process.env.ATTENDANCE_ADMIN_SECRET) throw new Error("Unauthorized");
    const link = await ctx.db.query("checkoutLinks").withIndex("by_session", q => q.eq("stripeSessionId", args.stripeSessionId)).unique();
    if (!link || link.eventRegistrationId) throw new Error("No safe checkout association");
    const delivery = await ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.eq("key", "welcome/" + link.registrationId)).unique();
    if (!delivery || delivery.token !== args.token || delivery.sentAt) return;
    await ctx.db.patch(delivery._id, { leaseUntil: 0, sentAt: args.error ? undefined : Date.now(), error: args.error });
    if (!args.error) await ctx.db.patch(link.registrationId, { confirmationEmailSent: true });
  },
});

export const getNonResponsiveLabels = query({
  args: { adminSecret: v.string() },
  returns: v.array(v.id("registrations")),
  handler: async (ctx, { adminSecret }) => {
    requireAdmin(adminSecret);
    // Complete set for the existing getAll admin surface, never a visible-page subset.
    const ids: Id<"registrations">[] = [];
    for await (const label of ctx.db.query("adminApplicantLabels")) {
      if (label.nonResponsive) ids.push(label.registrationId);
    }
    return ids;
  },
});

export const setNonResponsiveLabel = mutation({
  args: { adminSecret: v.string(), id: v.id("registrations"), nonResponsive: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { adminSecret, id, nonResponsive }) => {
    requireAdmin(adminSecret);
    if (!await ctx.db.get(id)) throw new Error("Applicant not found");
    const existing = await ctx.db.query("adminApplicantLabels")
      .withIndex("by_registrationId", q => q.eq("registrationId", id)).unique();
    if (existing) {
      await ctx.db.patch(existing._id, { nonResponsive });
    } else if (nonResponsive) {
      await ctx.db.insert("adminApplicantLabels", { registrationId: id, nonResponsive: true });
    }
    // Deliberately no registration, lifecycle, history, scheduler or email writes.
    return null;
  },
});

export const getPendingInformationLabels = query({
  args: { adminSecret: v.string() },
  returns: v.array(v.id("registrations")),
  handler: async (ctx, { adminSecret }) => {
    requireAdmin(adminSecret);
    const ids: Id<"registrations">[] = [];
    for await (const label of ctx.db.query("adminApplicantLabels")) {
      if (label.pendingMoreInformation) ids.push(label.registrationId);
    }
    return ids;
  },
});

export const setPendingInformationLabel = mutation({
  args: { adminSecret: v.string(), id: v.id("registrations"), pendingMoreInformation: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { adminSecret, id, pendingMoreInformation }) => {
    requireAdmin(adminSecret);
    const registration = await ctx.db.get(id);
    if (!registration) throw new Error("Applicant not found");
    // A stale tab cannot add a flag after review. Clearing is always allowed.
    if (pendingMoreInformation && (registration.status !== "pending" || registration.archivedAt != null)) {
      throw new Error("Only active pending applicants can be flagged");
    }
    const existing = await ctx.db.query("adminApplicantLabels")
      .withIndex("by_registrationId", q => q.eq("registrationId", id)).unique();
    if (existing) await ctx.db.patch(existing._id, { pendingMoreInformation });
    else if (pendingMoreInformation) await ctx.db.insert("adminApplicantLabels", {
      registrationId: id, nonResponsive: false, pendingMoreInformation: true,
    });
    // No registration, access, scheduler, or email writes.
    return null;
  },
});
