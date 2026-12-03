# Independent runner7670 fault review — NOT APPROVED

Offline review checkpoint: 2026-12-02 20:40 CST. Only this report and convex/deletionRunnerFaults7670.test.ts authored by this reviewer. No production writes, live calls, deploy, commit, push, or gate change. Concurrent implementation means this is a hash-bound checkpoint, not certification of subsequent edits.

## Executable result

Command: npx vitest run convex/deletionRunnerFaults7670.test.ts

**5 passed, 1 failed**, 638ms total, 20:40:27 CST. No scheduled transaction errors or unhandled asynchronous failures. All integration fixtures use fake timers and drain scheduled functions, including afterEach. The failing test is retained as an ordinary regression test, not skipped or expected-failure.

Passed:
- Corruption of the LAST registration manifest entry after an applicant-session deletion and a relationship patch in the same page. Explicit ordering assertions establish prior work. Nested mutation rollback restores the session, entire relationship document, absence of relationship postFingerprint, applied=0, and cursor=null. Thrown error leaves phase=execute/runnerState=blocked; pause preserves blocked, retry rejects, reconcile cannot bless corruption.
- Direct real tick handler with injected transient runMutation failure: epoch consumed on every attempt; stale failing epoch changes no state or scheduling; persisted and scheduled delays exactly 2s/4s/8s; four attempts exhaust to paused; nextAt cleared; provider-like private payload replaced by fixed sanitized error.
- Real exported stepJob with real convex-test DB and injected storage boundary: first blob disappears, second fails; photo cursor/phase unchanged; replay deletes already-absent first blob safely and finishes second. Subsequent real scheduled verification completes.
- Stop immediately after ledger creation: exactly one ledger, cleanup pending and fence held. Inject failure AFTER actual first DB deletion independently in deletionKeys and deletionManifest; rollback retains all staging. Resume each page; fence remains until empty staging confirmed; terminal done has one ledger and empty staging.
- Concurrent start/pause controller calls plus replay of pre-controller epoch: old tick is a complete no-op; final resume/scheduler drain yields done and exactly one ledger.

Failed (confirmed R3):
- Lost ownership leaves authenticated status.runnerState **running**, expected blocked. A foreign-owner lock replaces the fixture's activeJobId, scheduled tick stops, yet status falsely reports active runner and retains nextAt. Existing code returns immediately on ownership mismatch. Fix in executor owner scope: consume epoch, mark THIS job blocked/ownership-lost, clear nextAt, fixed sanitized error; do not patch the foreign lock. Alternatively derive effective status from ownership, but non-running must be observable. Re-run this test unchanged after fix.

Type checking: npx tsc --noEmit --pretty false produced no diagnostics. No broad tests rewritten.

## Final source review at this checkpoint

Reviewed complete deletionExecutor.ts, permanentDeletion.ts, schema runner change, relationship helper, and release gate, plus their working-tree backend diffs.

- R1 source corrected: one durable page per scheduled tick; finite total 10,000 pages / 30 minutes rather than 256 pages / 60 seconds. Epoch, steps and deadline persist across normal slices. Budget exhaustion pre-destructive initiates bounded cancellation cleanup, destructive work pauses with fence retained. start/retry/reconcile intentionally begins a new operator run budget. Large-population actual integration proof belongs to separate worker and is NOT claimed here.
- R2 resolved at handler-boundary executable level: retry consumes epoch and schedules only next epoch; stale replay cannot accelerate or exhaust retry count.
- R3 remains executable failure as above.
- R4 resolved with actual thrown-check integration regression, not just explicit phase=blocked fixture.
- Public controllers requireAdmin; raw step/tick are internal. Execute retains typed confirmation/fingerprint/schema/gate/fence/watermark validation. No client cursor/epoch reset API.
- Nested executor mutation retains rollback boundary. Success and failure both consume epoch. Ledger insert and cleanup transition are atomic. Empty staging precedes own-lock release. No deadline unlock exists.
- Reconciliation cannot expand manifest or override fingerprint. Scan manifest insertion now deduplicates and rejects changed fingerprint. Verification recovery repeats photos and verification from the beginning. Gate exemption remains only pre-destructive cancellation cleanup, never destructive completion.
- Source release gate remains CLOSED, returning legacy email send fencing blocker. Mock opening is test-local only.

## Exact residual unsupported cases / limitations

1. R3 test must pass before independent runner approval.
2. Storage test injects a faithful nontransactional provider boundary; it does not prove actual Convex storage missing-ID deletion behavior or provider/network failures. Real storage integration still needed for that property.
3. Transient test invokes the real registered tick handler against a small context harness. It proves retry classification/state/scheduling arguments, not real backend transient error wrapping or actual scheduler delivery during an outage.
4. Concurrent controllers run under convex-test serialization, not real distributed OCC contention. Production retry/transaction guarantees are platform assumptions; separate local real-backend integration must supply its own evidence.
5. Ledger interruption here is after committed insertion/transition, plus staging mutation rollback. Process kill exactly between ledger insert and transition is not injected; transactional atomicity is assumed, not a crash-process proof.
6. This file does not run >12,600 rows. Other worker owns >12,700 actual-row automatic scheduler integration. Do not substitute a manual step loop or this small fixture for that evidence.
7. Global population scans and alias/key cross-products mean 10,000 pages is a safety ceiling, not a promise that every arbitrarily large population completes. Large mixed-relationship/high-alias fixtures need separate capacity evidence. Time bound is not a maximum maintenance-outage guarantee.
8. Repeated authenticated start while running resets budget/backoff by design; stale scheduled epochs cannot do so. If product requires a lifetime job budget rather than an operator-run budget, start must reject running or preserve accounting. No unauthorized bypass shown.

No release approval; external sender drain/ownership evidence and explicit separate activation approval remain mandatory.

## Reviewed SHA-256 checkpoint

- deletionExecutor.ts: 4b29046cbd03de87b9dca66b2713c05def6fe945f0c7895586fe5c4258009817
- permanentDeletion.ts: d4ca3ddf5b0e7a31bce42cd103cfbb509cdc72a99014412ecff0d81ab494439a
- schema.ts: 66e09bb4c0c0bf8f1792348883bccb21af121a4ab12e9848fecdddd2ae5d5ca6
- permanentDeletionReleaseGate.ts: 3bdfe290a2ff28b513d0da1f205cef7623c7a652295d00dca88a90863cdadcef
- deletionRunnerFaults7670.test.ts: 8f2b4cc1fa07aed56c575ffbcac9dbe32a9303c5ff6344e20f6c31f08164325a
