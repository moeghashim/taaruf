import { hijabResponse } from "./hijab";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const prayerCommitment = v.union(
  v.literal("sometimes"),
  v.literal("strive_five"),
  v.literal("always_five"),
  v.literal("five_and_sunnah")
);

const photoSharingPermission = v.union(
  v.literal("yes"),
  v.literal("no"),
  v.literal("ask_me_first")
);
const searchStatus = v.union(v.literal("active"), v.literal("paused"), v.literal("inactive"));
const interestType = v.union(
  v.literal("admin_suggested"),
  v.literal("man_interested"),
  v.literal("woman_interested"),
  v.literal("mutual_interest")
);
const matchStatus = v.union(
  v.literal("new"),
  v.literal("reviewing"),
  v.literal("contact_shared"),
  v.literal("declined"),
  v.literal("paused"),
  v.literal("closed")
);
const shareStatus = v.union(
  v.literal("drafted"),
  v.literal("shared"),
  v.literal("viewed"),
  v.literal("interested"),
  v.literal("declined"),
  v.literal("follow_up_needed"),
  v.literal("closed")
);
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
const interestVisibility = v.union(
  v.literal("internal_only"),
  v.literal("admin_actionable")
);
const interestAdminStatus = v.union(
  v.literal("pending"),
  v.literal("requested"),
  v.literal("declined"),
  v.literal("matched")
);
const interestFlowStatus = v.union(
  v.literal("private_documented"),
  v.literal("awaiting_inbound_response"),
  v.literal("kept_open"),
  v.literal("bio_review"),
  v.literal("awaiting_final_approvals"),
  v.literal("awaiting_photo_request"),
  v.literal("awaiting_photo_response"),
  v.literal("photos_visible"),
  v.literal("contact_shared"),
  v.literal("declined"),
  v.literal("closed")
);
const interestDecision = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("declined"),
  v.literal("kept_open")
);
const approvalDecision = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined")
);
const photoDecision = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined")
);
const interestFlowEventActor = v.union(
  v.literal("applicant"),
  v.literal("admin"),
  v.literal("system")
);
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
const eventEligibilityStatus = v.union(
  v.literal("approved_member"),
  v.literal("awaiting_background_check")
);
const eventRegistrationEmailKind = v.union(
  v.literal("approved"),
  v.literal("waitlisted"),
  v.literal("confirmation_request"),
  v.literal("cancelled"),
  v.literal("reminder")
);
const eventWaitlistStatus = v.union(
  v.literal("active"),
  v.literal("removed")
);

export default defineSchema({
  externalProfileGrantsV2: defineTable({
    version: v.literal(2), ownerRegistrationId: v.id("registrations"), tokenHash: v.string(),
    fields: v.array(v.union(v.literal("name"), v.literal("bio"), v.literal("career"), v.literal("lookingFor"), v.literal("photos"))),
    consentStatement: v.string(), consentRecordedAt: v.number(), photoConsentConfirmed: v.boolean(),
    createdAt: v.number(), expiresAt: v.number(), revokedAt: v.optional(v.number()), createdBy: v.optional(v.literal("authenticated_shared_admin")),
  }).index("by_tokenHash", ["tokenHash"]).index("by_ownerRegistrationId", ["ownerRegistrationId"]),
  externalProfileShares: defineTable({
    ownerRegistrationId: v.id("registrations"), tokenHash: v.string(),
    createdAt: v.number(), expiresAt: v.number(),
    // Owner authorization covers text access; photos require separate grant consent.
    ownerConsentConfirmed: v.boolean(), consentRevokedAt: v.optional(v.number()),
    externalPhotoConsent: v.optional(v.object({ reporter: v.literal("Layla"), statement: v.literal("reports applicant consent"), messageId: v.literal("7897"), inReplyTo: v.literal("7895"), reportedAt: v.literal("2026-12-03T21:39:00Z"), recordedAt: v.number(), actor: v.literal("authenticated_shared_admin") })),
    externalPhotoConsentRevokedAt: v.optional(v.number()),
  }).index("by_tokenHash", ["tokenHash"]).index("by_owner", ["ownerRegistrationId"]),
  // Deliberately separate from participant-readable interest/match documents.
  privateDecisionNotes: defineTable({
    authorRegistrationId: v.id("registrations"), fromRegistrationId: v.id("registrations"), toRegistrationId: v.id("registrations"),
    interestId: v.optional(v.id("interests")), matchId: v.optional(v.id("matches")),
    action: v.string(), stage: v.string(), note: v.optional(v.string()), requestId: v.optional(v.string()), createdAt: v.number(),
  }).index("by_actor_request", ["authorRegistrationId", "requestId"]).index("by_interest", ["interestId"]).index("by_match", ["matchId"]),
  adminApplicantLabels: defineTable({ registrationId: v.id("registrations"), nonResponsive: v.boolean(), pendingMoreInformation: v.optional(v.boolean()) }).index("by_registrationId", ["registrationId"]),
  adminNameChangeAudits: defineTable({ registrationId: v.id("registrations"), oldName: v.string(), newName: v.string(), actor: v.literal("authenticated_shared_admin"), reason: v.string(), createdAt: v.number() }).index("by_registrationId", ["registrationId"]),
  profileContentCopyAudits: defineTable({
    operationKey: v.string(), request: v.string(), sourceId: v.id("registrations"), targetId: v.id("registrations"),
    beforeTarget: v.string(), sourceFingerprint: v.string(), afterFingerprint: v.optional(v.string()),
    expectedFingerprint: v.string(), sourceNumber: v.number(), targetNumber: v.number(),
    copiedStorageIds: v.array(v.id("_storage")), changedFields: v.array(v.string()),
    state: v.union(v.literal("prepared"), v.literal("applied"), v.literal("rolled_back")),
    createdAt: v.number(), rolledBackAt: v.optional(v.number()),
  }).index("by_operationKey", ["operationKey"]),

  registrationMergeAudits: defineTable({
    operationKey: v.string(), request: v.string(), before: v.string(), afterFingerprint: v.string(),
    sourceId: v.id("registrations"), targetId: v.id("registrations"), createdAt: v.number(),
    rolledBackAt: v.optional(v.number()), rollbackFingerprint: v.optional(v.string()),
  }).index("by_operationKey", ["operationKey"]),
  interestReopenAudits: defineTable({
    operationKey: v.string(), interestId: v.id("interests"), fingerprint: v.string(), snapshot: v.string(), actor: v.literal("admin"), reason: v.string(), createdAt: v.number(),
  }).index("by_operationKey", ["operationKey"]),
  deliveryCancellationAudits: defineTable({
    operationKey: v.string(), authorization: v.string(), snapshot: v.string(), createdAt: v.number(),
  }).index("by_operationKey", ["operationKey"]),
  // Kept off registration documents: raw spreads must never disclose birthdays.
  registrationBirthdays: defineTable({ registrationId: v.id("registrations"), dateOfBirth: v.string() }).index("by_registrationId", ["registrationId"]),
  profileRejectionNotices: defineTable({
    registrationId: v.id("registrations"), email: v.string(),
    state: v.union(v.literal("pending"), v.literal("sending"), v.literal("accepted"), v.literal("cancelled"), v.literal("needs_reconciliation")),
    notBefore: v.optional(v.number()), attempts: v.number(), nextAttemptAt: v.number(), createdAt: v.number(), updatedAt: v.number(),
    firstAttemptAt: v.optional(v.number()), providerId: v.optional(v.string()), detail: v.optional(v.string()),
    payload: v.optional(v.object({ from: v.string(), to: v.array(v.string()), subject: v.string(), text: v.string() })),
  }).index("by_registrationId", ["registrationId"]).index("by_state_and_nextAttemptAt", ["state", "nextAttemptAt"]),
  approvalWelcomeNotices: defineTable({
    registrationId: v.id("registrations"), email: v.string(),
    state: v.union(v.literal("pending"), v.literal("sending"), v.literal("accepted"), v.literal("cancelled"), v.literal("needs_reconciliation")),
    notBefore: v.optional(v.number()), attempts: v.number(), nextAttemptAt: v.number(), createdAt: v.number(), updatedAt: v.number(),
    firstAttemptAt: v.optional(v.number()), providerId: v.optional(v.string()), detail: v.optional(v.string()),
    payload: v.optional(v.object({ from: v.string(), to: v.array(v.string()), subject: v.string(), text: v.string(), reply_to: v.string() })),
  }).index("by_registrationId", ["registrationId"]).index("by_state_and_nextAttemptAt", ["state", "nextAttemptAt"]),
  photoUploads: defineTable({
    storageId: v.id("_storage"),
    registrationId: v.optional(v.id("registrations")),
    signupCapabilityHash: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_storageId", ["storageId"]),
  checkoutLinks: defineTable({
    stripeSessionId: v.string(), registrationId: v.id("registrations"),
    eventRegistrationId: v.optional(v.id("eventRegistrations")),
    receiptAttempt: v.optional(v.number()), createdAt: v.number(),
  }).index("by_session", ["stripeSessionId"]),
  // Armed sends never expire: provider acceptance may outlive the claim lease.
  eventSensitiveSends: defineTable({
    eventId: v.id("events"), registrationId: v.id("registrations"),
    key: v.string(), token: v.string(), armedAt: v.number(),
    state: v.union(v.literal("sending"), v.literal("uncertain")),
  }).index("by_eventId", ["eventId"]).index("by_key", ["key"]),
  eventSendReconciliations: defineTable({
    key: v.string(), token: v.string(), outcome: v.union(v.literal("accepted"), v.literal("not_accepted")),
    evidence: v.string(), reconciledAt: v.number(),
  }).index("by_key", ["key"]),
  receiptDeliveries: defineTable({
    protocol: v.optional(v.literal("v2")),
    key: v.string(), token: v.string(), leaseUntil: v.number(), firstAttemptAt: v.number(),
    sentAt: v.optional(v.number()), error: v.optional(v.string()),
    name: v.string(), email: v.string(), eventTitle: v.optional(v.string()),
    eventReference: v.optional(v.string()), referenceOnly: v.optional(v.boolean()),
    registrationStatus: v.optional(v.union(v.literal("pending"), v.literal("waitlisted"))),
    profileUrl: v.optional(v.string()),
  }).index("by_key", ["key"]),
  suggestionOptins: defineTable({
    matchId: v.id("matches"), state: v.union(v.literal("waiting"), v.literal("advanced"), v.literal("cancelled")), createdAt: v.number(),
  }).index("by_matchId", ["matchId"]).index("by_state", ["state"]),
  suggestionInvitations: defineTable({
    suggestionId: v.id("suggestionOptins"), recipientId: v.id("registrations"), email: v.string(),
    initialSentAt: v.optional(v.number()), reminderSentAt: v.optional(v.number()), escalatedAt: v.optional(v.number()),
  }).index("by_suggestionId", ["suggestionId"]),
  suggestionDeliveries: defineTable({
    suggestionId: v.id("suggestionOptins"), recipientId: v.id("registrations"), key: v.string(),
    kind: v.union(v.literal("invitation"), v.literal("reminder"), v.literal("review")),
    state: v.union(v.literal("pending"), v.literal("sending"), v.literal("sent"), v.literal("cancelled"), v.literal("reconcile")),
    email: v.string(), activationAt: v.optional(v.number()), attempts: v.number(), nextAt: v.number(), firstAttemptAt: v.optional(v.number()), providerId: v.optional(v.string()),
  }).index("by_key", ["key"]).index("by_state_and_nextAt", ["state", "nextAt"]),
  registrations: defineTable({
    finalCommitmentInterestId: v.optional(v.id("interests")),
    finalCommitmentMatchId: v.optional(v.id("matches")),
    finalCommitmentAt: v.optional(v.number()),
    matchingEmailSuppressed: v.optional(v.boolean()),
    // Permanent retirement: rollback must preserve securityRetiredAt.
    mergedIntoRegistrationId: v.optional(v.id("registrations")),
    securityRetiredAt: v.optional(v.number()),
    approvalWelcomeSuppressedAt: v.optional(v.number()),
    backgroundMatchmakingOptIn: v.optional(v.boolean()),
    backgroundMatchmakingConsentUpdatedAt: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    lastRestoredArchivedAt: v.optional(v.number()),
    archivedBy: v.optional(v.union(v.literal("participant"), v.literal("admin"))),
    archivedByRegistrationId: v.optional(v.id("registrations")),
    // Legacy/internal identifier. Keep for compatibility, but human-facing
    // applicant references should use publicApplicantNumber.
    applicantNumber: v.optional(v.number()),
    // INVARIANT: public human-facing identifier. Once assigned, never patched
    // and never reused, even after deleteRegistration. Allocation goes through
    // nextPublicApplicantNumber in convex/registrations.ts, backed by the
    // `publicApplicantNumberHighWaterMark` row in `settings`. See AGENTS.md.
    publicApplicantNumber: v.optional(v.number()),
    name: v.string(),
    age: v.number(),
    gender: v.union(v.literal("male"), v.literal("female")),
    maritalStatus: v.string(),
    education: v.string(),
    job: v.string(),
    email: v.string(),
    emailCanonical: v.optional(v.string()),
    phone: v.string(),
    phoneCanonical: v.optional(v.string()),
    nameCanonical: v.optional(v.string()),
    describeYourself: v.optional(v.string()),
    lookingFor: v.optional(v.string()),
    backgroundCheck: v.optional(v.string()),
    paymentStatus: v.optional(
      v.union(v.literal("pending"), v.literal("paid"), v.literal("failed"))
    ),
    stripeSessionId: v.optional(v.string()),
    amountPaid: v.optional(v.number()),
    confirmationEmailSent: v.optional(v.boolean()),
    adminNotes: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected")
    ),
    searchStatus: v.optional(searchStatus),
    searchStatusNote: v.optional(v.string()),
    createdAt: v.number(),
    profileAccessToken: v.optional(v.string()),
    profileAccessTokenIssuedAt: v.optional(v.number()),
    profileCompletionStatus: v.optional(
      v.union(v.literal("not_started"), v.literal("in_progress"), v.literal("completed"))
    ),
    profileCompletedAt: v.optional(v.number()),
    profileLastUpdatedAt: v.optional(v.number()),
    profileUpdateRequestedAt: v.optional(v.number()),
    profileUpdateEmailSent: v.optional(v.boolean()),
    profileUpdateEmailSentAt: v.optional(v.number()),
    profileUpdateEmailError: v.optional(v.string()),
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
    applicantNotesToAdmin: v.optional(v.string()),
    activeMatchId: v.optional(v.id("matches")),
  })
    .index("by_gender", ["gender"])
    .index("by_status", ["status"])
    .index("by_applicantNumber", ["applicantNumber"])
    .index("by_publicApplicantNumber", ["publicApplicantNumber"])
    .index("by_email", ["email"])
    .index("by_emailCanonical", ["emailCanonical"])
    .index("by_phoneCanonical", ["phoneCanonical"])
    .index("by_nameCanonical", ["nameCanonical"])
    .index("by_stripeSessionId", ["stripeSessionId"])
    .index("by_profileAccessToken", ["profileAccessToken"]),

  // Append-only provider callbacks for retired jobs; no workflow authority.
  retiredDeliveryResults: defineTable({
    deliveryId: v.id("femaleWorkflowDeliveries"), resetAuditId: v.id("pairTestResetAudits"),
    attempt: v.number(), success: v.boolean(), receivedAt: v.number(),
    error: v.optional(v.string()), rateLimited: v.optional(v.boolean()), retryAfterMs: v.optional(v.number()),
  }).index("by_deliveryId", ["deliveryId"]),
  contactReleaseEmails: defineTable({
    matchId:v.id("matches"), recipientId:v.id("registrations"), key:v.string(), email:v.string(),
    releaseAt:v.number(), activationAt:v.number(), createdAt:v.number(),
    status:v.union(v.literal("pending"),v.literal("sending"),v.literal("sent"),v.literal("failed"),v.literal("cancelled")),
    attempts:v.number(),nextAttemptAt:v.number(),leaseUntil:v.optional(v.number()),firstAttemptAt:v.optional(v.number()),sentAt:v.optional(v.number()),providerId:v.optional(v.string()),cooldownUntil:v.optional(v.number()),error:v.optional(v.string()),
    payload:v.optional(v.object({from:v.string(),to:v.array(v.string()),cc:v.optional(v.array(v.string())),subject:v.string(),text:v.string(),html:v.optional(v.string())})),
  }).index("by_key",["key"]).index("by_matchId",["matchId"]).index("by_status_due",["status","nextAttemptAt"]).index("by_cooldown",["cooldownUntil"]),
  femaleWorkflowDeliveries: defineTable({
    resetAuditId: v.optional(v.id("pairTestResetAudits")),
    resetAt: v.optional(v.number()),
    lateResult: v.optional(v.object({ attempt: v.number(), success: v.boolean(), receivedAt: v.number(), error: v.optional(v.string()) })),
    interestId: v.id("interests"), recipientId: v.id("registrations"),
    kind: v.union(v.literal("final_request"), v.literal("brother_review"), v.literal("sister_confirmation"), v.literal("pending_review"), v.literal("contacts_ready")),
    key: v.string(), status: v.union(v.literal("pending"), v.literal("sending"), v.literal("sent"), v.literal("failed"), v.literal("cancelled")),
    attempts: v.number(), nextAttemptAt: v.number(), leaseUntil: v.optional(v.number()),
    finalActivationAt: v.optional(v.number()),
    finalRecipientEmail: v.optional(v.string()),
    reviewActivationAt: v.optional(v.number()),
    sisterActivationAt: v.optional(v.number()),
    sisterAcceptedAt: v.optional(v.number()),
    sisterRecipientEmail: v.optional(v.string()),
    providerCooldownUntil: v.optional(v.number()),
    providerPayload: v.optional(v.object({ from: v.string(), to: v.array(v.string()), subject: v.string(), text: v.string() })),
    firstAttemptAt: v.optional(v.number()), sentAt: v.optional(v.number()), error: v.optional(v.string()), createdAt: v.number(),
  }).index("by_kind_and_status_and_nextAttemptAt", ["kind", "status", "nextAttemptAt"]).index("by_key", ["key"]).index("by_interestId", ["interestId"]).index("by_interestId_and_status", ["interestId", "status"]).index("by_status_and_nextAttemptAt", ["status", "nextAttemptAt"]).index("by_providerCooldownUntil", ["providerCooldownUntil"]),
  // Legacy hourly counters retained for compatibility; no longer read or written.
  interestLookups: defineTable({ registrationId: v.id("registrations"), windowStart: v.number(), count: v.number() }).index("by_registrationId", ["registrationId"]),
  // Activation-only ledger: absence means zero. Never derive from interest history.
  eventInterestWithdrawals: defineTable({
    registrationId: v.id("registrations"),
    eventId: v.id("events"),
    count: v.number(),
    updatedAt: v.number(),
  }).index("by_registrationId_and_eventId", ["registrationId", "eventId"]),
  interests: defineTable({
    finalHoldAt: v.optional(v.number()),
    finalReopenedAt: v.optional(v.number()),
    applicantWithdrawnAt: v.optional(v.number()),
    adminRemovedAt: v.optional(v.number()),
    canonicalInterestId: v.optional(v.id("interests")),
    canonicalizedAt: v.optional(v.number()),
    slotReturnedAt: v.optional(v.number()),
    femaleWorkflow: v.optional(v.object({
      state: v.union(v.literal("private_documented"), v.literal("awaiting_brother_review"), v.literal("awaiting_sister_confirmation"), v.literal("pending_admin_approval"), v.literal("contacts_released"), v.literal("declined"), v.literal("revoked")),
      reviewTokenHash: v.optional(v.string()), reviewTokenIssuedAt: v.optional(v.number()), reviewExpiresAt: v.optional(v.number()),
      brotherAcceptedAt: v.optional(v.number()), sisterConfirmedAt: v.optional(v.number()), adminReleasedAt: v.optional(v.number()),
    })),
    senderPhotoConsent: v.optional(v.union(v.literal("yes"), v.literal("no"))),
    senderPhotoConsentRevokedAt: v.optional(v.number()),
    testReset: v.optional(v.object({ at: v.number(), reason: v.string(), actor: v.literal("admin") })),
    fromRegistrationId: v.id("registrations"),
    toRegistrationId: v.id("registrations"),
    eventId: v.id("events"),
    rank: v.optional(v.number()),
    source: interestSource,
    status: interestStatus,
    visibility: interestVisibility,
    adminStatus: v.optional(interestAdminStatus),
    notes: v.optional(v.string()),
    matchId: v.optional(v.id("matches")),
    inboundInterestNotificationSentAt: v.optional(v.number()),
    inboundInterestNotificationError: v.optional(v.string()),
    declineNotificationSentAt: v.optional(v.number()),
    declineNotificationError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_fromRegistrationId", ["fromRegistrationId"])
    .index("by_toRegistrationId", ["toRegistrationId"])
    .index("by_fromRegistrationId_and_eventId_and_source", ["fromRegistrationId", "eventId", "source"])
    .index("by_fromRegistrationId_and_testReset", ["fromRegistrationId", "testReset"])
    .index("by_toRegistrationId_and_testReset", ["toRegistrationId", "testReset"])
    .index("by_canonicalInterestId", ["canonicalInterestId"])
    .index("by_pair_event_and_testReset", ["fromRegistrationId", "toRegistrationId", "eventId", "testReset"])
    .index("by_submission_quota", ["fromRegistrationId", "eventId", "source", "testReset", "slotReturnedAt"])
    .index("by_fromRegistrationId_and_status", ["fromRegistrationId", "status"])
    .index("by_fromRegistrationId_and_toRegistrationId", ["fromRegistrationId", "toRegistrationId"])
    .index("by_fromRegistrationId_and_toRegistrationId_and_eventId", ["fromRegistrationId", "toRegistrationId", "eventId"])
    .index("by_toRegistrationId_and_status", ["toRegistrationId", "status"])
    .index("by_status", ["status"])
    .index("by_eventId", ["eventId"])
    .index("by_matchId", ["matchId"]),

  events: defineTable({
    legacyNamedSendExposed: v.optional(v.boolean()),
    visibility: v.optional(v.union(v.literal("default"), v.literal("selected"))),
    selectedApplicantIds: v.optional(v.array(v.id("registrations"))),
    publicEventNumber: v.optional(v.number()),
    title: v.string(),
    eventCode: v.string(),
    eventMonth: v.string(),
    series: v.string(),
    description: v.optional(v.string()),
    location: v.string(),
    startsAt: v.number(),
    endsAt: v.number(),
    status: eventStatus,
    maleCapacity: v.number(),
    femaleCapacity: v.number(),
    registrationOpensAt: v.optional(v.number()),
    registrationClosesAt: v.optional(v.number()),
    interestSubmissionClosesAt: v.optional(v.number()), // Legacy metadata; never gates submissions.
    interestSubmissionsEnabled: v.optional(v.boolean()),
    adminNotes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_startsAt", ["startsAt"])
    .index("by_series_and_eventMonth", ["series", "eventMonth"])
    .index("by_series_and_startsAt", ["series", "startsAt"])
    .index("by_interestSubmissionsEnabled", ["interestSubmissionsEnabled"])
    .index("by_eventCode", ["eventCode"]),

  eventAttendees: defineTable({
    eventId: v.id("events"),
    registrationId: v.id("registrations"),
    addedAt: v.number(),
  }).index("by_eventId_and_registrationId", ["eventId", "registrationId"]),

  eventRegistrations: defineTable({
    eventId: v.id("events"),
    registrationId: v.id("registrations"),
    supersededBy: v.optional(v.id("eventRegistrations")),
    mergedIntoRegistrationId: v.optional(v.id("registrations")),
    gender: v.union(v.literal("male"), v.literal("female")),
    registrationStatus: eventRegistrationStatus,
    confirmationStatus: eventConfirmationStatus,
    attendanceStatus: eventAttendanceStatus,
    eligibilityStatus: eventEligibilityStatus,
    confirmedAt: v.optional(v.number()),
    confirmationRequestedAt: v.optional(v.number()),
    confirmationExpiresAt: v.optional(v.number()),
    waitlistedAt: v.optional(v.number()),
    waitlistCarryoverFromEventId: v.optional(v.id("events")),
    approvedAt: v.optional(v.number()),
    rejectedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    checkedInAt: v.optional(v.number()),
    noShowMarkedAt: v.optional(v.number()),
    receiptAttempt: v.optional(v.number()),
    registrationReceivedEmailSentAt: v.optional(v.number()),
    registrationReceivedEmailError: v.optional(v.string()),
    adminNotes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_eventId", ["eventId"])
    .index("by_registrationId", ["registrationId"])
    .index("by_registrationStatus", ["registrationStatus"])
    .index("by_eventId_and_registrationId", ["eventId", "registrationId"])
    .index("by_eventId_and_gender", ["eventId", "gender"])
    .index("by_eventId_and_registrationStatus", ["eventId", "registrationStatus"])
    .index("by_eventId_and_gender_and_registrationStatus", ["eventId", "gender", "registrationStatus"])
    .index("by_mergedIntoRegistrationId", ["mergedIntoRegistrationId"])
    .index("by_eventId_and_mergedIntoRegistrationId", ["eventId", "mergedIntoRegistrationId"])
    .index("by_registrationId_and_attendanceStatus", ["registrationId", "attendanceStatus"]),

  eventWaitlistEntries: defineTable({
    eventId: v.id("events"),
    registrationId: v.id("registrations"),
    gender: v.union(v.literal("male"), v.literal("female")),
    status: eventWaitlistStatus,
    sourceEventId: v.optional(v.id("events")),
    sourceEventRegistrationId: v.optional(v.id("eventRegistrations")),
    removedAt: v.optional(v.number()),
    adminNotes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_eventId", ["eventId"])
    .index("by_registrationId", ["registrationId"])
    .index("by_eventId_and_registrationId", ["eventId", "registrationId"])
    .index("by_eventId_and_status", ["eventId", "status"])
    .index("by_eventId_and_gender_and_status", ["eventId", "gender", "status"])
    .index("by_status", ["status"])
    .index("by_registrationId_and_status", ["registrationId", "status"]),

  eventRegistrationEmails: defineTable({
    protocol: v.optional(v.literal("v2")),
    eventRegistrationId: v.id("eventRegistrations"),
    eventId: v.id("events"),
    registrationId: v.id("registrations"),
    attemptToken: v.optional(v.string()),
    claimUntil: v.optional(v.number()),
    kind: eventRegistrationEmailKind,
    sentAt: v.optional(v.number()),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_eventRegistrationId", ["eventRegistrationId"])
    .index("by_eventRegistrationId_and_kind", ["eventRegistrationId", "kind"])
    .index("by_registrationId", ["registrationId"])
    .index("by_eventId_and_kind", ["eventId", "kind"]),

  // Private operational history: no public reader or general bridge access.
  adminEmailChangeAudits: defineTable({
    registrationId: v.id("registrations"), oldEmail: v.string(), newEmail: v.string(),
    reason: v.string(), actor: v.literal("authenticated_shared_admin"), createdAt: v.number(),
  }).index("by_registrationId", ["registrationId"]),

  // Real administrative removals are distinct from synthetic test resets.
  adminPairRemovalAudits: defineTable({
    operationKey: v.string(), request: v.string(), snapshot: v.string(), createdAt: v.number(),
  }).index("by_operationKey", ["operationKey"]),

  // Restricted operational audit: intentionally no public query or mutation.
  pairTestResetAudits: defineTable({
    operationKey: v.string(), request: v.string(), snapshot: v.string(), createdAt: v.number(),
  }).index("by_operationKey", ["operationKey"]),

  matchmakerNotifications: defineTable({
    matchId: v.id("matches"), recipientId: v.id("registrations"), key: v.string(),
    status: v.union(v.literal("pending"), v.literal("claimed"), v.literal("sent"), v.literal("failed")),
    createdAt: v.number(), activationAt: v.optional(v.number()), claimedAt: v.optional(v.number()), completedAt: v.optional(v.number()),
  }).index("by_key", ["key"]),
  matches: defineTable({
    suggestionOptinStartedAt: v.optional(v.number()),
    suggestionOptinAlertAt: v.optional(v.number()),
    suggestionDeliveryAlertAt: v.optional(v.number()),
    finalHoldAt: v.optional(v.number()),
    matchmakerApprovalHistory: v.optional(v.array(v.object({actorRegistrationId: v.id("registrations"), previousApprovalAt: v.number(), confirmedAt: v.number()}))),
    matchmakerConsentHistory: v.optional(v.array(v.object({ maleApprovalAt: v.optional(v.number()), femaleApprovalAt: v.optional(v.number()), reopenedAt: v.number(), reopenedBy: v.id("registrations") }))),
    matchmakerPresentedAt: v.optional(v.number()),
    matchmakerWithdrawnAt: v.optional(v.number()),
    matchmakerWithdrawnBy: v.optional(v.id("registrations")),
    maleMatchmakerApprovalAt: v.optional(v.number()),
    femaleMatchmakerApprovalAt: v.optional(v.number()),
    maleFollowup: v.optional(v.object({status: v.union(v.literal("contact_made"), v.literal("getting_to_know"), v.literal("not_proceeding"), v.literal("engaged")), authorRegistrationId: v.id("registrations"), updatedAt: v.number()})),
    femaleFollowup: v.optional(v.object({status: v.union(v.literal("contact_made"), v.literal("getting_to_know"), v.literal("not_proceeding"), v.literal("engaged")), authorRegistrationId: v.id("registrations"), updatedAt: v.number()})),
    contactGate: v.optional(v.union(v.literal("pending_admin_approval"), v.literal("contacts_released"))),
    adminReleasedAt: v.optional(v.number()),
    testResetAt: v.optional(v.number()),
    maleRegistrationId: v.id("registrations"),
    femaleRegistrationId: v.id("registrations"),
    interestType,
    status: matchStatus,
    adminNotes: v.optional(v.string()),
    interestId: v.optional(v.id("interests")),
    initiatedBy: v.optional(v.union(v.literal("admin_recommendation"), v.literal("interest_signal"))),
    followUpNeeded: v.optional(v.boolean()),
    followUpAt: v.optional(v.number()),
    closedReason: v.optional(v.string()),
    matchNotificationSentAt: v.optional(v.number()),
    matchNotificationError: v.optional(v.string()),
    contactSharedNotificationSentAt: v.optional(v.number()),
    contactSharedNotificationError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_maleRegistrationId", ["maleRegistrationId"])
    .index("by_femaleRegistrationId", ["femaleRegistrationId"])
    .index("by_status", ["status"]),

  profileShares: defineTable({
    revokedAt: v.optional(v.number()),
    ownerRegistrationId: v.id("registrations"),
    recipientRegistrationId: v.id("registrations"),
    includeImages: v.boolean(),
    status: shareStatus,
    adminNotes: v.optional(v.string()),
    shareToken: v.string(),
    interestId: v.optional(v.id("interests")),
    matchId: v.optional(v.id("matches")),
    sentAt: v.optional(v.number()),
    respondedAt: v.optional(v.number()),
    responseNote: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    viewedAt: v.optional(v.number()),
  })
    .index("by_ownerRegistrationId", ["ownerRegistrationId"])
    .index("by_recipientRegistrationId", ["recipientRegistrationId"])
    .index("by_shareToken", ["shareToken"])
    .index("by_status", ["status"]),

  applicantLoginTokens: defineTable({
    registrationId: v.id("registrations"),
    tokenHash: v.string(),
    expiresAt: v.number(),
    consumedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_registrationId", ["registrationId"]),

  applicantSessions: defineTable({
    registrationId: v.id("registrations"),
    sessionHash: v.string(),
    expiresAt: v.number(),
    revokedAt: v.optional(v.number()),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
  })
    .index("by_sessionHash", ["sessionHash"])
    .index("by_registrationId", ["registrationId"]),

  interestFlows: defineTable({
    interestId: v.id("interests"),
    fromRegistrationId: v.id("registrations"),
    toRegistrationId: v.id("registrations"),
    flowStatus: interestFlowStatus,
    recipientDecision: interestDecision,
    requesterFinalApproval: approvalDecision,
    recipientFinalApproval: approvalDecision,
    photoDecision: photoDecision,
    photoRequestedByRegistrationId: v.optional(v.id("registrations")),
    bioVisibleAt: v.optional(v.number()),
    // Explicit source action, not pair-wide propagation (legacy flags are ambiguous).
    requesterExplicitFinalAt: v.optional(v.number()),
    recipientExplicitFinalAt: v.optional(v.number()),
    requesterFinalApprovalAt: v.optional(v.number()),
    recipientFinalApprovalAt: v.optional(v.number()),
    photoRequestedAt: v.optional(v.number()),
    photoDecisionAt: v.optional(v.number()),
    photosVisibleAt: v.optional(v.number()),
    contactSharedAt: v.optional(v.number()),
    finalApprovalNotificationSentAt: v.optional(v.number()),
    finalApprovalNotificationError: v.optional(v.string()),
    keepOpenExpiresAt: v.optional(v.number()),
    closedReason: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_interestId", ["interestId"])
    .index("by_fromRegistrationId_and_flowStatus", ["fromRegistrationId", "flowStatus"])
    .index("by_toRegistrationId_and_flowStatus", ["toRegistrationId", "flowStatus"])
    .index("by_keepOpenExpiresAt", ["keepOpenExpiresAt"]),

  interestFlowEvents: defineTable({
    interestFlowId: v.id("interestFlows"),
    interestId: v.id("interests"),
    actor: interestFlowEventActor,
    actorRegistrationId: v.optional(v.id("registrations")),
    eventType: v.string(),
    message: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_interestFlowId_and_createdAt", ["interestFlowId", "createdAt"])
    .index("by_interestId", ["interestId"]),

  settings: defineTable({
    key: v.string(),
    value: v.string(),
  }).index("by_key", ["key"]),
});
