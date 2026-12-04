# Runner7670 controller contract
All public functions in permanentDeletion require adminSecret. Production release gate remains CLOSED.
- begin({id, confirmation}) -> jobId: starts automatic bounded inventory, stops at ready for explicit execute.
- execute({jobId, fingerprint, confirmation}) -> null: explicitly authorizes irreversible execution and automatically runs through verification/cleanup.
- resume({jobId}) -> null: starts/resumes paused runnable job; never bypasses evidence-blocked state.
- pause({jobId}) -> null: invalidates scheduled epoch; retains maintenance fence.
- retry({jobId}) -> null: retries transient/budget-paused phase unchanged; evidence blocks require reconcile.
- reconcile({jobId}) -> null: authenticated revalidation, no caller phase/cursor/reset authority. Pre-destructive blocks resume original checkpoint (idempotent manifest); post-destructive verify blocks restart full photo absence + verification, other failures retry original immutable checkpoint. Does not repair/delete arbitrary evidence or unlock. Missing evidence blocks again.
- cancel({jobId}) -> null: only before destructive transition; automatically bounded cleanup. Gate reclosure does not stop safe pre-destructive staging cleanup; schema drift still fails closed.
- status({jobId}) -> existing fields plus runnerState ('running'|'paused'|'blocked'|'idle'), runnerEpoch, runnerSteps, runnerDeadlineAt, runnerNextAt, runnerError, retryCount, canReconcile.

## Scheduling and recovery budgets
Each scheduled slice is one bounded transactional page, with automatic durable continuation: 10,000 pages or 30 minutes per operator run. This cap supports the rehearsed workload but is not a production throughput or maximum-outage guarantee. Pre-destructive exhaustion initiates separately bounded cancellation cleanup; post-destructive or cleanup exhaustion pauses under fence. Recognized transient failures retry after2/4/8seconds then pause. Unknown failures block. Every scheduled attempt consumes its epoch, including failures; stale attempts cannot advance progress or retries. Lost ownership marks this job blocked without altering the foreign fence.

resume/retry intentionally opens a new operator-run budget at the existing checkpoint; it does not change manifest, phase or cursor. Repeated authenticated resume is not a lifetime-budget guarantee. Gate reclosure permits pre-destructive cancellation cleanup and verified completion cleanup of job-owned keys/manifest. Schema drift remains blocked even for cleanup. Before verified completion, post-destructive gate reclosure requires compatible separately authorized gate restoration; never unlock by timeout.

## Validation migration
Public resume now returns null and starts automation, rather than returning a page phase. Controller tests drain the real synthetic scheduler to ready/done. Manual executor-page fixtures use fake timers to isolate their intentional page driver; separate runner/fault suites cover scheduled behavior. Initial real 256-page budget failed the12,700-row rehearsal; this was corrected and rerun without per-page calls or budget renewals. Earlier failed review snapshots remain evidence, superseded only by final acceptance.

Installed convex-test accepts finishAllScheduledFunctions(advanceTimers,maxIterations) at runtime although its declaration omits the second argument; the large runner fixture supplies a bounded11,000 limit. All production scheduling remains independent of test timers.
