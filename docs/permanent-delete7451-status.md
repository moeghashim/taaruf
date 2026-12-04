# Permanent deletion implementation checkpoint

Historical 7451 checkpoint, superseded by the [7623 implementation status](permanent-delete7623-status.md). The obsolete 7451 browser harness was removed; its evidence remains historical.

Release status at this checkpoint: BLOCKED — UI-only review candidate, NOT an executable erasure release.
No production queries/writes, deployment, email, merge or production signoff.

## Implemented after checkpoint 2b73252
- Durable login/profile-link/backfill send reservations precede provider calls. Unresolved and accepted sends remain deletion blockers; no TTL reclamation or retry pretending uncertainty is safe.
- Atomic bounded synthetic erasure integrates typed relationship closure and capability revocation without invoking matching, capacity promotion or mail. Mixed text, cross-pair links, secondary identity references and indirect send dependencies block.
- Provenance-checked Deleted applicant projection in authenticated counterpart closed history and UI. Existing visibility is preserved; ambiguous private disclosure cases block rather than widen visibility.
- Population-independent read-only inventory pages (100 rows / 512 KB read bound), demonstrated on 12,461 synthetic rows. Every receipt explicitly says executionAuthorized=false. This is NOT a multi-page snapshot or execution permit.
- Offline historical manifest preflight rejects absent/uncertain provenance; even receipt assertions cannot authorize execution without independent authenticity verification. Parent inventory: eight uncertain, zero verified; no historical execution.
- Minimal admin register remains original public applicant number plus specific $10 fee status only. All new fee records remain unknown; generic amountPaid/paymentStatus is not proof.
- Existing merge inventory now includes reservations and blocks merge when present, preserving its completeness contract.

## Independent review and fixes
Review identified residual secondary identity references, private inbound visibility widening, and one-direction-only cross-pair checks. Added residual-reference blocking, restored visibility authorization before projection, preserved visibility during closure, conservatively blocked disclosure-dependent cases, and added bidirectional relationship checks/regressions.

## Remaining implementation and authority blockers (hard gate retained)
1. Atomic executor still uses bounded whole-schema scanning (500/table, 4000 total). Paginated preflight does not cure execution scalability: a complete write-fenced manifest/index ownership protocol covering EVERY writer and opaque audit field remains required. Raising limits or trusting independently paged snapshots is unsafe.
2. All other outbound families, legacy requests already in flight, provider history and post-delete resurrection/dedupe need complete fencing/reconciliation proof. Accepted reservations deliberately block until reviewed reconciliation; no unsafe auto-clear.
3. Mixed free-text snapshots, arbitrary flow event types, shared storage, event/checkout relationships and ambiguous disclosure history fail closed; no guessed redaction.
4. Verified historical intentional-deletion receipts and exclusive resumable execution remain unavailable. Orphan status is not provenance.
5. Isolated hosted backend unavailable/not configured in this task. Local HTTP and browser evidence is synthetic UI boundary proof, not hosted backend deletion certification. No backup/export/provider erasure claim.

## Validation
See evidence/permanent-delete7451/README.md and final-* logs. Local production build uses localhost Convex and temporary offline Google-font mock map; production font configuration unchanged. Browser proof covers desktop/mobile and actual unauthenticated local HTTP with external requests denied. Transaction tests mock the hard gate only for synthetic mechanics; separate real-gate regression remains mandatory. Never describe those tests as release authorization.
