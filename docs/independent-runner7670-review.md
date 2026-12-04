# Independent runner7670 review — FINDINGS OPEN / NOT APPROVED

Review scope: offline worktree only; no live calls, deployment, commit, push or activation. Production release gate must remain closed. Implementation is being written concurrently; snapshots below are not final-code certification.

## Immediate blocking design finding R1 — overall budget cannot equal scheduling slice

The initial `docs/runner7670-api.md` specifies maximum 256 pages or 60 seconds **per operator run**, automatic pre-destructive cancellation on exhaustion, and manual start/retry after post-destructive exhaustion. This cannot meet the stated >12,600-row automatic-run requirement. At 32 rows/page, even one full scan of 12,601 rows requires at least 394 calls (additional table/key/phase work excluded). Inventory therefore cancels before ready. An all-owned fixture requires roughly 1,182 calls for inventory + manifest execution + manifest cleanup alone, plus discovery, other tables, verification and photos. Requiring operator clicks each 256 pages is not durable automatic completion.

Required correction: distinguish bounded **scheduled slice** from finite **total run safety budget**. Exhausting an ordinary slice must durably schedule the next slice without cancelling/resetting progress or requesting human clicks. Persist run-wide accounting across slices; use a documented finite total steps/deadline large enough for the required fixture (and explicit retry/backoff accounting). Total exhaustion may cancel pre-destructive work only through fenced bounded cleanup; after destructive transition it must pause with fence retained. Test automatic >256-step inventory and >256-step execution/cleanup through scheduler progression, not a manual `stepJob` loop. Time/page bounds are not a maximum maintenance-outage guarantee.

## Immediate implementation finding R2 — transient retry must consume epoch

First runner snapshot: `tick` success increments `runnerEpoch`, but its catch/retry branch schedules the SAME epoch and does not update it. Duplicate deliveries of a failed tick can each consume retry budget and schedule another same-epoch tick. A delayed duplicate can retry earlier than the persisted backoff and exhaust retries without distinct scheduled attempts. Advance epoch atomically on retry scheduling as on successful scheduling; test replay of the old failing epoch cannot change retryCount/steps/nextAt or schedule more work. This is a concurrency/backoff issue, not observed double deletion (successful pages do advance epochs).

## Additional snapshot findings

- **R3 (medium, observability):** `tick` returns silently on lost/mismatched ownership while leaving runnerState=running and runnerNextAt populated. The chain ends, but authenticated status falsely advertises active progress. Fail closed without touching the foreign lock; mark this job blocked/ownership-lost with sanitized status, or derive effective status from current ownership. Test that the other lock is untouched and the stranded job is visibly non-running.
- **R4 (medium, recovery policy):** `pauseRunner` unconditionally overwrites runnerState=blocked with paused. For thrown executor errors, phase remains execute/photos/cleanup rather than phase=blocked. Thus pause followed by retry bypasses the explicit reconcile-only controller requirement (the underlying failing check still reruns, so this is not evidence of arbitrary cursor/deletion bypass). Preserve evidence-blocked state on pause or reject pause there, and test thrown-check blocks as well as phase=blocked residuals.

## Interruption / security review of first complete runner snapshot

- Public begin/start/resume/retry/pause/reconcile/execute/cancel/status each call requireAdmin; tick and raw step use internalMutation. No public cursor, epoch, phase or manifest override. Explicit execute checks typed confirmation, current ready fingerprint, fence, schema, release gate and retirement watermarks. Post-destructive cancel remains rejected.
- Execute pages delete rows or patch relationships and save postFingerprint/cursor in one nested mutation. Installed Convex SDK (`registration.ts`, runMutation documentation) explicitly promises subtransaction rollback on thrown errors; the catch therefore does not commit half a failed page. This is a sound design choice, pending fault-injection proof for a failure after an earlier row in the same page. Previous committed pages intentionally cannot roll back.
- Photos use only staged photo keys; cursor advances after deletion and absence checks. A verification reconciliation restarts photos and all verification tables, rather than accepting an arbitrary cursor. It does not expand the manifest or repair evidence. Repeated storage deletion must be tested on already-absent blobs and failures partway through a page.
- Verification completion inserts ledger and transitions to cleanup atomically. Cleanup removes job-keyed staging in bounded batches; only empty staging transitions to terminal and clears its own fence. There is no deadline unlock. Success epoch changes suppress old ticks; concurrent pause/retry/execute serialize through job/lock writes.
- Cleanup gate exemption is limited to pre-destructive cancellation with applied=0, not post-destructive cleanup; schema mismatch still blocks both. This deliberately retains the fence if the gate closes after erasure; recovery needs compatible authorized gate state, not an unlock override.
- Persisted thrown error strings are sanitized to fixed messages. Returned status does not include keys, manifests, copied identities or raw provider errors. Evidence blocker messages originate from reviewed planner/table constants; no arbitrary caught message is persisted.
- R4 was corrected in a subsequent source snapshot: pause now preserves runnerState=blocked. Regression test remains required. R1/R2/R3 remain open in the snapshot reviewed here.

## Executable evidence collected during implementation

- `vitest run convex/deletionExecutorGate.test.ts convex/deletionExecutorPrivacy7623.test.ts convex/permanentDeletionReleaseGate.test.ts`: 4/4 passed (20:33:56 CST). Gate rejection and technical staging privacy mechanics only, not automatic runner proof.
- `vitest run convex/deletionExecutor.test.ts -t "manifest tampering|postcheck detects|photo ownership|schema drift|watermarks"`: 6 passed / 3 skipped (20:35:01 CST), BUT stderr repeatedly reports scheduled tick `Transaction already committed or rolled back` from convex-test. Therefore exit 0 is NOT clean scheduler evidence. Existing manual-step tests need fake timers plus explicit scheduled-function draining/isolation to avoid background ticks racing the manual driver or surviving tests. Diagnose any remaining errors rather than suppressing output. No production failure is inferred from this emulator symptom alone.

## Required missing fault evidence (new six-test runner suite snapshot)

The new `deletionRunner7670.test.ts` tests scheduled happy path, pause/start, gate reclosure cancellation, original budget behavior, blocked verification repair, and manifest tampering. Its manifest rollback fixture contains only the registration: tampering fails before any successful write, so despite the test name it does **not** prove rollback after a prior deletion/relationship patch in the same page. Add two or more manifest entries with the later entry corrupt, and assert earlier data/postFingerprint/cursor all remain unchanged. Also missing: transient catch/backoff exhaustion with sanitized provider-like payload; stale failing epoch replay; pause after thrown error; lock loss status; storage failure after an earlier blob; interruption during both staging cleanup tables and immediately after ledger creation; concurrent controllers; >12,600 rows through automatic scheduler. These are evidence gaps, not claims all those mechanisms are broken.

## Review checkpoint (2026-12-02, approximately 20:36 CST)

Implementation remains under active revision. R1 (256-page overall budget) and R3 (lost-lock misleading running status) remain present. R2 now advances epoch in catch and schedules epoch+1: source fix observed, targeted transient replay proof still missing. R4 source fix observed. No approval or final-code pass is issued. Parent must re-review the final budget/scheduler changes and require the missing executable evidence above; this report is not a substitute for that gate.

New runner suite: `vitest run convex/deletionRunner7670.test.ts` **6/6 passed cleanly**, 20:35:46 CST, 900ms total. It explicitly tests the inadequate original 256-page cancellation contract, so green results do not resolve R1. Full existing executor + privacy suite also returned 11/11 passed (70.91s), including the 12,600-row **manual step driver**, but emitted the scheduled transaction errors noted above. That fixture is neither >12,600 nor automatic-run evidence.

Latest source checkpoint SHA-256 (not a release commit):
- deletionExecutor.ts: `f513117ee8cd59cdef335d2371a4d2cb5cfb8e482dcced4173d91049d3e16c7e`
- permanentDeletion.ts: `d4ca3ddf5b0e7a31bce42cd103cfbb509cdc72a99014412ecff0d81ab494439a`
- schema.ts: `66e09bb4c0c0bf8f1792348883bccb21af121a4ab12e9848fecdddd2ae5d5ca6`
- deletionRunner7670.test.ts: `d5bdc5221e0776a12510d61b6c1c87f569e46a97362fa63ecd2a797491473d60`

Only this review document was authored by the reviewer. No live calls, deployments, pushes or commits. Existing release blockers, external drain/ownership evidence and separate activation approval remain mandatory.
