# Permanent deletion7623 — reviewable implementation, release blocked

Based on current-live 2c569966805bc2a37e1e32c76d0794ffbfa2995a. Prior PR228/head549ddb0 is preserved. Fresh metadata-only verification matched both live hosts and all120 backend module hashes against delete7623 baseline and withdrawal-ribbon7579 receipt. No application production query/mutation/deployment occurred.

## Implemented
- All ordinary mutation writers pass a non-generated transactional maintenance fence; AST tests reject raw/dynamic/reexport bypasses except narrowly reviewed controller/executor aliases.
- Exclusive resumable manifest: alias/photo discovery, relationship dependency pass, bounded32-row cross-product inventory, exact fingerprints, typed confirmation, execution, storage/residual postchecks, private staging cleanup before unlock. Interrupted execution resumes; no TTL unlock and no cancellation after destructive transition.
- Structured counterpart history closes with verified Deleted applicant, no profile/photo/contact/action capability. Target-authored private notes erased; other applicant documents preserved. Opaque/mixed/shared ownership blocks rather than guessed redaction.
- Scoped durable sender reservations with frozen provider-key/payload replay; ambiguous provider attempts remain blockers. Server-only photo storage and profile-copy prepare/finish resolve only their own proven complete operation. Old reusable upload endpoint retired.
- Payload-bound checkout intents prevent delayed consumed create resurrection; webhook dedupe validates exact session/status/amount. Unrelated applicants remain functional.
- Admin-only lightweight preview, durable current-job discovery, explicit bounded resume/cancel/execute, ready fingerprint confirmation, cursor-paged two-field ledger. No self-service. Both number watermarks preserved. Specific $10 fee stays unknown absent verified purpose/refund evidence; event amount is not evidence.

## Recovery7670 follow-up (supersedes manual-runner description)
Durable one-page scheduled continuations now replace per-page Continue clicks.10,000-page/30-minute operator-run budgets, epochs, pause/retry and authenticated evidence re-verification preserve exact manifest/fence authority. Safe pre-destructive cleanup survives gate reclosure; schema drift still blocks. No post-destructive cancel or TTL unlock. Full verification after a residual block must succeed before cleanup/unlock.

Current validation:206files/2,626tests, strict types, full lint0errors and production build;11desktop/mobile browser tests. Independent runner supported-domain PASS after budget, retry-epoch, blocked-pause and lost-ownership findings corrected. Actual isolated Convex12,700-owned-session run completed1,290scheduled pages in138.433seconds without per-page calls or budget renewals; predecessor/final-hunk provenance and fault-injection limits explicitly documented. See evidence/delete7670/README.md and docs/independent-runner7670-acceptance.md. This is not activation approval or a guaranteed outage bound.

## Previous verification (7623 baseline)
204 files /2611 synthetic tests pass (bounded2-worker final whole-suite run). Independent reviewer separately passed all2611 and reports supported-domain PASS, not production certification. Strict TypeScript clean. Full convex+src ESLint has zero errors (existing warnings). Production build and11 desktop/mobile browser checks pass, including active/archive, typed confirmation, lost begin recovery and601-row ledger. Actual isolated localhost backend accepts implementation and proves unchanged hard gate rejects begin without deleting synthetic applicant. Browser APIs are synthetic mocks; actual backend checks separately documented. See evidence/delete7623/README.md and independent-supported-domain-review7623.md.

## Mandatory limits / approval boundary
Hard-coded release gate remains CLOSED. Synthetic mechanics tests mock that gate only; real-gate tests do not. Operational proof is still required for pre-fence external requests, already-issued upload URLs, provider/storage ambiguity, out-of-band imports/deploy writers, and backups. No universal/full erasure claim; external provider receipts and sent copies remain.

Mixed counterpart notes, free-text/audit snapshots, shared photos, provider-linked/merged identities, uncertain history, numeric references, oversized photo fanout/neighborhoods fail closed with reconciliation blockers.8 historical missing references remain uncertain,0 verified intentional deletions; all excluded.

Review publication only. No DCO signoff, merge, live release, real deletion, historical cleanup, or email authorized. Hosted frontend preview is UI-review-only unless an isolated compatible backend is explicitly proven; do not submit real profiles.
