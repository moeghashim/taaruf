# Issue97 backend contract
New module api.matchmakerMatching:
- getMine({sessionHash}): the [query implementation](../convex/matchmakerMatching.ts) owns the return shape. Applicant-facing approval and connection status follow the [workflow guide](female-website-interest-flow.md#applicant-final-approval-status). Contacts/name only after release, photos only explicit global yes. Drafts excluded. Includes historical manual contact-shared records.
- setConsent({sessionHash,optedIn:boolean}) -> null. Independent of matches.
- approve -> null; arguments are defined by the [mutation validator](../convex/matchmakerMatching.ts). Confirmation and reservation follow the [commitment policy](final-approval-commitment.md).
- withdraw({sessionHash,matchId}) -> null; forbidden once contacts are released or the applicant owns the commitment.
- closeConnection / reopenHeldConnection -> null; validators are owned by the [mutations](../convex/matchmakerMatching.ts), lifecycle rules by the [commitment policy](final-approval-commitment.md), and closure reasons by the [private decision reason policy](private-decision-notes.md).
- followup -> null; arguments are defined by the [mutation validator](../convex/matchmakerMatching.ts). Only contact-shared records accept new submissions. Conditional note requirements and exact-retry acknowledgments follow the [private decision reason policy](private-decision-notes.md). Admin stored followup object {status,authorRegistrationId,updatedAt}; applicant projections expose only {status,updatedAt}.
Admin:
- present({adminSecret,matchId}) -> {alreadyPresented:boolean}; atomic both optin/eligibility recheck, portal notifications inserted once per participant, no emails sent by mutation.
- releaseContacts({adminSecret,matchId}) -> null; both explicit approvals plus admin release, also wired existing matches.updateStatus contact_shared.
- claimNotification({adminSecret,matchId,recipientId}) -> null or {deliveryId,key,email,name}; one permanent claim (no automatic retry after uncertain send); presentation only. Must call for each participant before sending approved notification email. Keys stable matchmaker:<matchId>:<recipientId>.
- recordNotification({adminSecret,deliveryId,sent:boolean}) -> null. Records sent/failed; failed/claimed never auto retries.
matches.getAll/getWorkbench include additive fields matchmakerPresentedAt, maleMatchmakerApprovalAt/femaleMatchmakerApprovalAt, maleFollowup/femaleFollowup, matchmakerWithdrawnAt/By; registrations.backgroundMatchmakingOptIn and backgroundMatchmakingConsentUpdatedAt. Draft creation unchanged.
No production deployment; no live sends. Portal presentation itself is durable notification; email integration must respect existing email rollout restrictions.
