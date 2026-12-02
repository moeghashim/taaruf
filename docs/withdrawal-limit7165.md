# Event-interest withdrawal limit (7165)

## Contract

Both applicant portals allow at most **three successful applicant-initiated interest withdrawals per applicant per event**. The fourth is rejected, leaving the interest, flow, counter and submission charge unchanged. Each eligible platform-submission withdrawal returns its existing charged submission slot exactly once. Manual/event-admin-origin interests have no platform charge to refund; their applicant-initiated event withdrawal still counts. Non-event introductions (the schema-required `manual-admin` sentinel event) retain their existing eligibility and do not use this event allowance.

`eventInterestWithdrawals` is a separate durable `(registrationId, eventId)` ledger. Missing row means zero, even if historical interests/flows show withdrawals. Only newly successful withdrawals after backend activation write it; querying creates nothing. No backfill, historical counting, timestamp inference, reset mutation, migration, cross-event carryover or live reset. Deleting/recreating an interest never deletes its ledger. Administrative cleanup remains unchanged and cannot refund this allowance. Registration identity is the existing registration ID; this task does not alter registration merge/delete write workflows. The one-pair merge scanner inventory includes the new table to retain its completeness/fingerprint guard; it does not move or reset ledger rows.

The indexed ledger read/write, withdrawal, flow closure, audit and slot return are one Convex mutation transaction. Convex optimistic concurrency retries conflicting transactions, including conflicting empty-index reads at first insert; a retry sees the committed counter. The existing returned-slot marker and new applicant-withdrawal marker make successful duplicate requests no-ops before quota consumption. Authentication/ownership still run first. Invalid eligibility and transaction failures consume nothing.

## Endpoint audit and preserved rules

- `/api/applicant/interests` POST `withdraw` calls `applicantInterests.withdrawOutbound`; both genders and direct authenticated Convex callers share enforcement. No second applicant event-interest withdrawal endpoint exists.
- `interests.updateStatus` is admin-secret protected and is deliberately not counted. Admin cleanup/reset/archive paths are unchanged.
- `/api/applicant/events` → `events.withdrawParticipation` is event **registration** withdrawal, unchanged.
- `/api/applicant/matchmaker` → `matchmakerMatching.withdraw`, opt-out, recipient declines, final declines and post-contact connection closure remain unchanged.
- Existing approved/non-archived session, ownership, canonical connection, participant eligibility, match linkage and stage restrictions are preserved. Sisters remain withdrawable only while private documented, internal only, pending admin status.
- **Guide distinction:** the actual existing brother workflow permits withdrawal after **Keep Open** (`kept_open`), as well as before an inbound response. The Information wording describes a narrower pre-response window; this task intentionally preserves the actual Keep Open behavior and does not silently enforce the guide wording. Any copy alignment is a separate approved change. Event dates, event cancellation or turning submissions off do not newly block otherwise eligible existing-interest withdrawals.

## UI and evidence boundaries

Dashboard and eligibility refresh expose the selected-event count/remaining; each interest exposes the viewer’s allowance for that interest’s own event, avoiding mixing historic/current event balances. `canWithdraw` continues to express stage eligibility; the UI additionally disables a capped action and explains why. The server is authoritative even with stale clients. Missing fields on a rolling-deploy response must not invent a zero balance.

For current applicant-facing feedback and its display lifetime, see the [withdrawal receipt guide](withdrawal-ribbon7579.md).

Synthetic Convex tests exercise production mutation/query functions against an in-memory schema. Browser tests mock API responses for both roles at 320/390/1280; these are UI evidence, **not** a hosted isolated-backend acceptance test. A guarded Vercel preview must not accept real applicant actions or be marked isolated without a separately approved isolated backend. The later Omar7172 approval, replying to7171, authorizes a separately isolated synthetic-only test backend. Production deployment, real records, real credentials, emails and paid resources remain prohibited.

## Local verification

- Full synthetic suite: **2298 tests / 176 files passed**, including **28 withdrawal integration tests**.
- Browser: **24/24** mocked Chromium cases across both roles and 320/390/1280px; reports/screenshots in `evidence/withdrawal7165*`.
- App TypeScript, scoped ESLint and whitespace checks passed.
- Regression review caught and fixed the manual-admin sentinel exclusion, narrow refresh projection, and additive-table merge inventory coverage before publication.
- Actual local Convex runtime verification now passes: `node ops/withdrawal7165-runtime.mjs`. See `evidence/withdrawal7165-runtime.json` and `evidence/withdrawal7165-runtime.md` for version, isolation proof, scenario outcomes and cleanup. Requests bypass the client mutation queue; assertions read persisted tables and verify them again after restarting the backend. This is a running local backend, not convex-test or a hosted preview.

## Release plan — NOT executed

1. Obtain review/preview approval and **new** DCO certification bound to the final contribution SHAs; never reuse PR220/221 certificates. Confirm the reviewed candidate still preserves baseline `73f6d63` and those PRs. Obtain separate production release authorization.
2. Verify the exact backend/frontend manifest and target deployment identities using the normal guarded release procedure. Before initial activation confirm the new ledger is absent/empty; if unexpectedly populated, stop and investigate, **do not reset it**. No migration or backfill is needed.
3. Deploy the additive schema **and backend enforcement first**, atomically as the approved backend version. That successful backend deployment is the activation boundary: all applicants start at zero because no ledger row exists, and eligible successful withdrawals from then on count even when initiated by older frontend clients. An old frontend can temporarily omit counters but cannot bypass the cap. Do not enable the new UI against the old unenforced backend.
4. Deploy/promote the exact matching frontend after confirming the backend version. Check non-mutating authenticated projections and approved synthetic isolated tests; do not use real applicants for a fourth-withdrawal test. Confirm fourth-withdrawal messaging and per-event counts. Record activation/version/receipts.
5. If frontend needs rollback, keep the enforced backend and additive schema/ledger in place and roll back frontend only; disclose temporarily missing counter UI. Prefer a forward backend fix. Do not roll backend back to unlimited-withdrawal code: that would open an uncounted interval. If enforcement itself is broken, stop affected writes via an approved incident procedure before any backend rollback; retain table and markers, never erase or decrement ledger. Re-enabling must resume the existing counts, not grant a new zero allowance. A rollback requiring schema removal or live data edits needs separate authorization.

No production/frontend promotion, live backend deployment, email, live-record edit, migration or production configuration write is part of this review package. The authorized disposable local test deployment is separate and is removed after verification.
