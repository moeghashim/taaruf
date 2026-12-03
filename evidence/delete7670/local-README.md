# Actual local rehearsal — in progress

- New localhost-only backend API47670/site47671; fresh synthetic SQLite, fresh instance secret/operator credential, separate storage, telemetry beacon disabled. No reused live/old environment, provisioning, email or live queries.
- Original production gate deployed unchanged locally and refused begin. Only disposable artifact gate then opened. Source/runtime/endpoint hashes recorded in local-*-hashes.json. Production source gate remains CLOSED.
- 12,700 owned sessions plus six profiles seeded. Initial real scheduled inventory failed workload requirement: automatically cancelled at 256 pages (7,776 scanned), cleaned staging and released lock with target retained in52.565seconds. 502 successful page steps including cleanup (256+246). This is measured local behavior, not a maximum downtime claim.
- A second actual large run uses explicitly logged operator budget renewals to exercise downstream mechanics on initial candidate. It must NOT be described as unattended end-to-end. It reached ready after448 pages /12,707 scanned rows and paused/resumed after160 destructive applications.
- Additional failure/reconciliation and updated no-renewal large-case proof are being collected. Final report will distinguish artifact revisions and true no-tab/no-click progression.

All published IDs/data are synthetic. Secrets and full SQLite remain privateops only. No production code edits, commit or push by rehearsal worker.

## Completed real recovery results
Initial candidate with six explicit run-budget renewals completed12,701 deletions in134.474seconds,1,288 page steps, zero remaining target/sessions/manifest/keys, fence released, one ledger row with fee unknown. This is mechanical proof, not unattended proof.
Authenticated invalid operators denied. Destructive pause stable and cancellation denied. Actual immutable-manifest row drift caused a scheduled page failure and retained fence; retry denied while evidence-blocked; restoring exact synthetic value plus authenticated reconcile resumed. Injected residual setting caused postcheck block; reconciling without removing evidence blocked AGAIN with no target ledger. Removing synthetic residual plus reconcile repeated full verification and completed.
Actual local-only gate reclosure allowed pre-destructive cancellation and automatic staging cleanup, preserving applicant. Optional local schema field drift blocked scheduled tick and retained global lock; restoring compatible schema then reconcile/cancel completed cleanup.

Updated production candidate now uses10,000-page/30-minute total run budget; its unmodified executor/controller/schema copied into local-only open-gate artifact. A fresh12,700-owned-row **no budget-renewal/no page-trigger calls** real scheduled run started20:39:17CST. Only explicit execute is issued at ready; observational queries do not drive progression. Proof pending below.
