# Backend contract — selected event access

For admin audience setup, see [README](../README.md). For receipt/notification payloads, send exclusion, retries and reconciliation, see the [receipt contract](selected7733-receipt-contract.md).

History exposes `eventReference` for removed audiences, `event: null`, owned registration statuses/id and `canWithdraw` only. The reference is `Event #<publicEventNumber>`, independent of applicant numbers and secret identifiers; it grants no access. See the [history UI contract](selected7733-history-contract.md) for rendering and withdrawal controls and the [route contract](selected7733-route-contract.md) for authenticated reads.

Applicant interests require both participants to retain access to the event before creation charges quota; name lookup and retries enforce the same target audience check. Existing relationships recheck both participants across explicit canonical/match provenance before exposing details or allowing guarded actions and notifications. Unrelated manual relationships remain independent; admin audit records remain available. See `convex/eventRelationshipAccess.ts` and `convex/eventRelationshipAccess.test.ts`.

Implementation notes:
- Audience list is bounded at 1000 unique existing non-retired applicant IDs.
- The existing-event audience editor uses `events.confirmAudience` through the admin event-registration route. In one mutation, it compares the reviewed visibility and applicant-ID set with the current audience (ignoring ID order and duplicates), rejects stale reviews, validates the proposed audience and applies the existing send-exclusion guards before updating access. It creates no enrollment, scheduled job or email ledger entry. Generic `events.update` remains compatible; it does not require the editor's expected-audience arguments.
- Audience-only edits never promote/expire/mutate enrollments. Removed applicants retain records and self-withdrawal.
- Legacy default events without a number omit eventReference until edited or receipt-claimed; supported creation/conversion to selected always assigns the number. No migration required.
- Login tokens authenticate only; current event audience is rechecked for actual operations. No code/reference grants access.

## Permanent legacy public-send fence

An event with legacy named-send exposure or any historical unversioned notification/receipt attempt cannot switch from default to selected. The admin error directs the operator to create a new selected event. V2-only history does not impose this permanent restriction; unresolved sensitive sends still exclude recipient removal. Existing default events need no migration, and new selected events work through V2. Conversion reads the same event and indexed ledger ranges that legacy claims/validation write, so Convex OCC prevents both operations succeeding concurrently. Ledgers, event associations and markers must survive merges, deletion safeguards and rollback.

Stage backend B1 before frontend F1. F0/B1 remains default-functional and selected-denying. F1/B0 is unsupported and has no automatic fallback. After selected data exists, never roll the backend below B1 or delete guards/ledgers; repair forward. F1 to F0 is a degraded selected-feature rollback requiring owner acceptance. Already public cached copies cannot be recalled.
