# Independent final runner7670 acceptance — supported-domain PASS

Historical 2026-12-02, 20:44 CST checkpoint; this verdict does not cover later review corrections. Current implementation policy is owned by the [runner API contract](runner7670-api.md); the [evidence README](../evidence/delete7670/README.md#review-fix-revision-2026-12-03) owns the outstanding final-byte local revalidation caveat.

2026-12-02, 20:44 CST checkpoint. Code review only, NOT activation or deployment approval. Scope: final runner/controller/schema, unchanged six fault regressions, test-driver migrations and supplied local-backend evidence. Only this document authored by this reviewer. No live calls, implementation/test edits, deployment, commit, push or gate changes.

## Independent execution

Ran exactly `npx vitest run convex/deletionRunnerFaults7670.test.ts` against the final source: **6/6 passed**, 20:42:18 CST, 635ms total (426ms tests), no stderr or unhandled scheduled errors. Fault test SHA remains identical to the previous failing review; no regression was weakened to accept the fix.

The six cases cover later-row rollback of earlier deletion plus relationship/postFingerprint; transient retry epochs/backoff/sanitization; lost ownership; partial storage failure/replay; ledger plus both staging cleanup interruptions; concurrent controllers/stale delivery. Storage and transient cases inject boundaries, not actual provider failures.

## R1–R4 disposition

- **R1 PASS for measured supported workload:** one page per scheduled tick, finite 10,000-attempt / 30-minute operator-run budget; successful slices and caught failures preserve deadline and consume steps. Ordinary slices do not renew budgets. Pre-destructive exhaustion enters bounded cancellation cleanup with its own budget; destructive/cleanup exhaustion pauses without unlocking. Explicit execute begins a new execution budget. This is not a lifetime job budget or maximum maintenance duration.
- **R2 PASS:** caught failures consume epoch and retry schedules only epoch+1. Unchanged regression proves stale failing replay cannot change state/schedule, 2s/4s/8s persisted delays, and pause after four failed attempts. Unknown safety errors block with fixed sanitized message.
- **R3 PASS:** ownership mismatch at executor lines 208–212 increments epoch, marks only this job blocked with fixed ownership-loss error, clears nextAt and leaves foreign lock untouched. The previously failing unchanged test now observes blocked authenticated status and intact foreign owner. Epoch/error properties additionally verified directly in source.
- **R4 PASS:** pause preserves runnerState=blocked even when the executor phase remains execute after a thrown safety check. Retry still rejects; reconcile reruns and cannot bless corrupt evidence.

No arbitrary client phase/cursor/epoch/manifest/fingerprint reset API found. All public controllers require admin authorization; raw tick/step remain internal. Verification reconciliation intentionally repeats photos and verification from their beginning; other phases retain checkpoint. Begin/execute preserve fence, schema, gate, typed confirmation/fingerprint and watermark checks. Destructive cancel remains forbidden. Empty staging precedes own-fence release; no deadline unlock. Ledger insertion and cleanup transition share a transaction.

For current authenticated resume/retry budget behavior, see the [runner API contract](runner7670-api.md). The former start alias has been removed.

## Evidence separation

1. **Synthetic integration / independently rerun:** six fault regressions above. Nested rollback tested after earlier writes; cleanup rollback tested after actual first deletion in each staging table. Concurrent controllers use convex-test serialization. Storage absent-blob behavior used a fake boundary at this checkpoint; the later actual-local replay finding and corrective pre-delete absence check are documented in the [evidence caveat](../evidence/delete7670/README.md#review-fix-revision-2026-12-03).
2. **Synthetic full suite / inspected, not independently rerun:** completed `evidence/delete7670/final-tests.log`: **206 files, 2,626 tests passed**, 90.71s, start 20:41:03 CST. Includes 9 runner tests and 12,600-owned-row automatic scheduler fixture (88.423s). No FAIL, Unhandled or Error: match found; stderr sections are named expected failure-path tests, not the earlier scheduled transaction race. This 12,600 fixture alone is not >12,600 proof.
3. **Actual local backend, synthetic data / worker evidence inspected:** `local-autonomous-result.json` records 12,700 owned sessions plus target, inventory ready at448 steps/46.331s, explicit consent execute, then done at842 execution/verification/cleanup steps and138.433s total. Applied12,701; target/session/key/manifest queries null; singleton no activeJobId; exactly one ledger for this target (three ledger rows total from distinct rehearsal targets). Inventory deadline constant; execution deadline constant; epochs/steps progress without budget renewals. `local-disconnect-proof.json` reports10 seconds without requests and progression194→291 steps. This is actual backend scheduling evidence, not production data or this reviewer's fresh backend execution. Earlier six-renewal run in local README is explicitly separate and is NOT unattended proof.
4. **Critical provenance distinction:** local-source-hashes records executor `4b29046c...`, the pre-R3-fix candidate, NOT final executor `01036d31...`. Controller/schema match final; local gate alone was opened in disposable artifact. Thus large automatic happy-path capacity is demonstrated on the budget-corrected predecessor; final ownership-loss fix is demonstrated by source review and unchanged synthetic regression, not by that local large run. Do not claim a final-byte-identical real-backend rehearsal.

## Test migration review

Birthday, registration, permanent-deletion and public relationship drivers replace repeated public resume/page loops with fake timers plus explicit scheduled draining, retaining ready/consent/done/data assertions. Authorization coverage adds all new controllers. Legacy raw-step mechanical/privacy fixtures isolate timers and clear them afterward; those are not scheduler evidence and are not counted as such. Separate scheduler suites provide drained progression. No observed assertion removal that conceals R1–R4.

## Remaining scope limits and release stop

Supported-domain PASS is for reviewed runner mechanics and measured owned-row workload, not arbitrary global table populations, alias cross-products, mixed relationship capacity, actual storage outages, production distributed contention, scheduler outages or process-crash durability. Real transaction rollback/OCC and atomic scheduler enqueue/checkpoint guarantees remain Convex platform assumptions. Ledger/cleanup interruption tests do not kill the backend between operations. Ownership-loss recovery cannot seize another owner's fence; authenticated reconcile requires ownership restored through separately authorized reconciliation.

Release gate source is unchanged (`git diff --quiet` exit0), hard-coded CLOSED: legacy email send fencing incomplete. Current gate-reclosed cleanup policy is defined in the [runner API contract](runner7670-api.md); the cancellation-only policy reviewed at this checkpoint was superseded. Separate sender-drain/ownership evidence and explicit activation authorization remain mandatory. **This report grants none.**

## SHA-256 reviewed checkpoint

- convex/deletionExecutor.ts: `01036d31b182a11bc051e993a7f8ac6eb08033a83115e009962358397ddb9e83`
- convex/permanentDeletion.ts: `d4ca3ddf5b0e7a31bce42cd103cfbb509cdc72a99014412ecff0d81ab494439a`
- convex/schema.ts: `66e09bb4c0c0bf8f1792348883bccb21af121a4ab12e9848fecdddd2ae5d5ca6`
- convex/permanentDeletionReleaseGate.ts: `3bdfe290a2ff28b513d0da1f205cef7623c7a652295d00dca88a90863cdadcef`
- convex/deletionRunnerFaults7670.test.ts: `8f2b4cc1fa07aed56c575ffbcac9dbe32a9303c5ff6344e20f6c31f08164325a`
- convex/deletionRunner7670.test.ts: `08f1506bf04e1fbfba907c874dd5db4d92556561a3aa81a463996fa97695b4b5`
- evidence/delete7670/local-autonomous-result.json: `50d1a57566f891b27d1464815909900d3af0e704eea66799d50b4bdabaf5cc71`
- evidence/delete7670/local-source-hashes.json: `bc93793858ce321dd854551ba21a6a5bfb5686546f750f541c36affffda5dd68`
- evidence/delete7670/final-tests.log: `5072f396b85b13a569048b31e57f357aa1a6064d3e0d291a09f477073a501f03`
