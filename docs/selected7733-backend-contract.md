# Backend contract — selected event access

For admin audience setup, see [README](../README.md). For receipt/notification payloads, send exclusion, retries and reconciliation, see the [receipt contract](selected7733-receipt-contract.md).

History exposes `eventReference` for removed audiences, `event: null`, owned registration statuses/id and `canWithdraw` only. The reference is `Event #<publicEventNumber>`, independent of applicant numbers and secret identifiers; it grants no access. See the [history UI contract](selected7733-history-contract.md) for rendering and withdrawal controls and the [route contract](selected7733-route-contract.md) for authenticated reads.

Applicant interests require both participants to retain access to the event before creation charges quota; name lookup and retries enforce the same target audience check. Existing relationships recheck both participants across explicit canonical/match provenance before exposing details or allowing guarded actions and notifications. Unrelated manual relationships remain independent; admin audit records remain available. See `convex/eventRelationshipAccess.ts` and `convex/eventRelationshipAccess.test.ts`.

Implementation notes:
- Audience list is bounded at 1000 unique existing non-retired applicant IDs.
- Audience-only edits never promote/expire/mutate enrollments. Removed applicants retain records and self-withdrawal.
- Legacy default events without a number omit eventReference until edited or receipt-claimed; supported creation/conversion to selected always assigns the number. No migration required.
- Login tokens authenticate only; current event audience is rechecked for actual operations. No code/reference grants access.
- No deployment, live data/email operations, commit or push.
