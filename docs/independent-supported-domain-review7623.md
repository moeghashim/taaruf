# Independent supported-domain review — 2026-12-02

## Verdict
PASS for the supported synthetic erasure domain at the tested shared-worktree snapshot. NOT production erasure certification or permission to open the hard release gate. No supported-domain code blocker was reproduced after the coordinated fixes settled.

## Evidence and boundary
- Final whole-suite run: 204 files, 2,611 tests passed (19:47:54 America/Chicago; 19.92 seconds). Command: npx vitest run. Log: /tmp/independent7623-all-final.log.
- Final TypeScript check: npx tsc --noEmit, no diagnostics. Log: /tmp/independent7623-types-final.log.
- Focused integration set: 16 files / 107 tests passed, then the latest registration change was rechecked with 18 focused tests. Final whole-suite run includes the newer executor test too.
- Actual production Convex handlers/schema/actions are invoked through convex-test in-memory database/storage, not a remote deployment. Mechanics suites explicitly mock only the closed release-gate blocker; separate unmocked tests prove the real gate rejects before acquiring maintenance or deleting data. HTTP-route suites mock Convex/provider transport. No live backend/provider/network erasure or deployment was used as evidence.

## Independently exercised
Migrated independentErasureReview7623.test.ts from obsolete reusable-URL success expectations to actual server store/ownership/receipt proof, while asserting the URL endpoint remains retired. Added actual post-erasure create allocation (public 79, legacy 901 after retiring 77/900), target-authored note deletion, counterpart-authored mixed-note zero-write rejection, and late new-email alias blocking across 140 aliases. Other focused coverage proves 12,600-row resume, cleanup privacy, all paged upload photos, shared references and dependency keys, unchanged counterpart profile, closed structured history, currentJob recovery, minimal paged ledger, schema-shape invalidation, raw-builder AST parity, durable sender ownership, exact webhook replay, new-signup intent consumption and copy reservation receipts.

Two existing registrations.test.ts event-signup fixtures were migrated to reserve a real payload-bound checkout intent instead of bypassing the new proof requirement. Existing email/phone identity-reuse assertions were preserved. No production file was edited by this reviewer.

## Residual scope / mandatory operational stop
The hard-coded permanentDeletionReleaseGate remains closed. Unknown legacy external senders, already issued reusable storage URLs, pre-fence provider/storage operations, backups and out-of-band dashboard/import/deploy writers require separate operational drain/reconciliation evidence. Successful synthetic storage absence is not proof about external providers or historical copies. Unresolved unowned reservations and prepared legacy copies block globally; target-scoped reservations block the target. No TTL or automatic release is accepted.

Mixed counterpart notes, free text/audits, shared photos, provider-linked/merged or historical missing identities, numeric references, excessive target-photo fanout and oversized relationship neighborhoods deliberately remain unsupported fail-closed cases. The retained internal ledger/closed history contains opaque identity bridges; admin register projection is only original number and fee status. These limits must not be described as universal erasure.

## Reviewed source SHA-256
- deletionExecutor.ts: f9089ef6ea34bb70039dc96b13e38cd6ef21e7b7b51305c047f291a25f48dd70
- photoUploads.ts: 417c2f1aaa51b75e138ffacda2c16cdf058d383c61bf6d5c7a33c8d7bda7187d
- profileContentCopy.ts: 8590a3206c5965e4e4ea037301b2385884970a84d63c82f8eb7d087c1a553a58
- permanentDeletion.ts: 2feeae0dabaa7956823306310bbe84df086b525d2b68c42bf2dc2f1dcfa4aec2
- registrations.ts: 3d0e1159af6bcdaafd40cc3d16cef2c25744bfa3bceb28bd989f87350cbe8c03
- providerSendFence.ts: e36326db67c6ab3a3483f6e89952a11d9ac338e6088f4352d3408c12200a989d
- create-checkout-session/route.ts: 6e0c16b498ceab66d83032d02e19b7eba43adb1f67f865975ec60f94b0fb1bc8
