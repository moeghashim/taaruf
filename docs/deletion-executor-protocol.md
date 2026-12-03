# Resumable admin erasure (release BLOCKED)

No live calls, deployment, email or provider-erasure certification. The independent release gate remains closed; mechanics tests alone mock it.

## Admin API
All functions in permanentDeletion require the server-only adminSecret. No applicant/self-service route exists.
- begin({id, confirmation}) returns jobId and atomically acquires global maintenance. Confirmation is DELETE followed by original public number (or UNKNOWN).
- status({jobId}) returns phase, scanned/applied counts, static blocker, ready-only fingerprint, confirmation, canCancel. No aliases, photos, notes, manifest, row IDs or profile payloads.
- begin automatically schedules inventory to ready; execute({jobId, fingerprint, confirmation}) starts automatic execution through postchecks and cleanup. Each scheduled tick advances one bounded transactional page and durably schedules its successor. No browser tab or per-page Continue click is required.
- pause invalidates scheduled epochs; start/resume/retry start a new bounded attempt at the saved checkpoint. Evidence-blocked jobs reject retry and require authenticated reconcile, which reruns checks rather than accepting caller-supplied phase, cursor or manifest authority.
- cancel({jobId}) starts automatic bounded cleanup, NOT immediate unlock. Cancellation is forbidden from the destructive transition onward, even before the first applied row. Pre-destructive cancellation cleanup may proceed with the activation gate reclosed; schema compatibility and fence ownership are still mandatory.

## Protocol
Every ordinary mutation reads deletionMaintenance through guardedServer. These admin controller mutations and internal executor intentionally use raw builders and explicitly verify ownership. Schema shape/index fingerprint changes retain the fence. Both public and legacy applicant-number watermarks are checked at begin and again before execution.

keys collects historical aliases and upload-owned storage IDs in 32-row pages. dependencies visits all structured relationships and records affected IDs. Each relationship plan uses bounded per-ID local neighborhoods and the existing deletionRelationships semantics, never population collect. scan then visits every reviewed table crossed against all key pages, so late aliases, photos and indirect relationship dependencies are checked regardless of table order.

Manifest holds IDs/digests, not copied private payloads. Execution rechecks each digest, deletes owned rows or closes structured relationships. Post-patch digests permit verify to prove retained closed history is exactly the applied result. Target-authored privateDecisionNotes are erased. Counterpart-authored mixed notes, opaque audits, shared photos and free-text relationships block without guessed redaction. Bearer profile shares are removed. No counterpart profile updates, capacity promotion or notifications occur.

photos deletes owned blobs and checks storage absence. verify repeats all-table/all-key residual checks. Only successful verification creates the ledger (admin projection: original number and $10 fee status unknown). cleanup deletes staging keys and manifest in bounded batches before terminal state and unlock. Interrupted cleanup is resumable. No TTL releases maintenance.

Scoped provider reservations block target/counterpart-linked execution; missing/empty provenance remains a global blocker. Unrelated scoped reservations do not block. Target image arrays over 32 and neighborhoods over 16 require reconciliation. Historical missing-profile provenance, mixed/provider snapshots and numeric interest references stay actionable blockers.

Operationally prohibit dashboard/import/deploy writes during maintenance: application wrappers cannot fence out-of-band access. All blockers require reviewed reconciliation; resume never silently clears a blocked state. Pre-destructive blocked jobs can cancel and re-inventory after reconciliation. Post-destructive verification reconciliation restarts photo absence and all-table verification; execute/photos errors retry their exact immutable checkpoint. Reconcile itself does not repair data, grant new deletion scope, bless changed manifest digests or unlock; unresolved evidence blocks again. Separately authorized evidence correction may still be required. Lost ownership and schema drift retain a visibly blocked state.

Each scheduled slice is one 32-row page with 256KB read pagination. An operator run is capped at 10,000 pages or 30 minutes; continuations within that cap are automatic. Budget exhaustion before destruction cancels into a separately bounded cleanup run; after destruction or during cleanup it pauses under the fence. Recognized transient failures use three delayed retries (2/4/8 seconds), then pause; unknown/safety failures block with sanitized status. Every success or failure consumes its epoch, so stale deliveries cannot advance or duplicate retries. These are work budgets, not a guaranteed outage maximum; runtime faults, large key cross-products and evidence blockers may retain maintenance longer. Never unlock because time elapsed.

## Synthetic proof
12,600 owned rows, interruption/resume, stale fingerprints, duplicate begin, fenced writers, tamper rollback, both watermarks, alias/photo pagination, shared-photo blocks, storage postchecks, structured relationship closure, indirect dependencies, authored/private mixed notes, admin authentication, confirmation, cleanup privacy, and unmocked release gate. Test success is not release approval.
