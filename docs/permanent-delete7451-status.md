# Permanent deletion implementation checkpoint

Release status: BLOCKED. No deployment, real-data query, deletion, email, merge, or production signoff performed.

Implemented:
- Disabled unsafe legacy delete endpoint; retained security-retirement rejection.
- Authenticated bounded preview, typed confirmation, same-origin existing admin bridge allowlist.
- Transactional re-planning, SHA-256 expected-state fingerprint, exact retry identity, minimal tombstone and two-field deleted register.
- Synthetic transaction deletes profile, birthday, credentials, owned metadata and storage. Archived and active profile fixtures covered.
- Related relationships/events/delivery/audit/copy/shared-photo cases block, not partially erase. Historical email aliases included. Both numbering watermark formats validated strictly before erasure.
- Application fee stays unknown: existing amountPaid/paymentStatus does not establish the specific $10 application fee or refund status.

## Independent review findings and hard stop
Legacy login and admin profile-link routes capture details and send outside a durable claim transaction. They can send after an otherwise simple erasure. This cannot be fixed by a last-minute read. A hard-coded, non-configurable release blocker in permanentDeletionReleaseGate.ts prevents EVERY real erasure. Synthetic tests mock this gate solely to validate the transaction; passing tests are not release approval.

Historical email receipt and malformed watermark findings were fixed. Remaining complete-reference handling, schema-field review and durable outbound send reservations require implementation. No claim of backup/export/provider erasure is made.

## Explicit outstanding work
- Durable send reservations for ALL outbound paths (login, profile links, event receipts, match/contact/review notifications), uncertain-send reconciliation, post-deletion resurrection/dedupe guards.
- Structured counterpart Deleted applicant history projection and versioned mixed-snapshot redaction. Current conservative implementation blocks all linked relationships/events.
- Verified application-fee evidence ingestion with exact purpose/currency/amount/refund proof; unknown must remain distinct from unpaid/refunded. No expanded accounting copies.
- Exclusive resumable historical runner with per-ID intentional-deletion provenance and receipt validation. No historical execution implemented; missing records are rejected, never inferred deleted.
- Isolated backend, local HTTP integration and desktop/mobile browser proof; no preview URL yet.

## Validation
Full synthetic suite: 179 files / 2337 tests passed (before adding one separate hard-stop regression). Typecheck passed. Scoped ESLint passed. Existing public-number tests migrated to authenticated preview flow without weakening number assertions.
Build attempted with localhost-only Convex URLs; failed in pre-existing next/font Google loader: Cannot read properties of null (reading '1'), src/app/layout.tsx. No successful build or browser verification claimed.

Do not deploy or remove the hard stop to bypass these blockers.
