# Recovery7670 destructive-stage review checklist

This checklist defines the review oracle, not activation approval. Final supported-domain dispositions and executable evidence are in independent-runner7670-acceptance.md and evidence/delete7670/README.md. Production gate remains closed. Eight uncertain historical cases are excluded.

## Interruption boundaries

| Boundary | Required invariant after interruption | Recovery proof required |
| --- | --- | --- |
| Ready → destructiveStarted | Exact final fingerprint and confirmation; ownership/schema/watermarks/gate checked atomically | Duplicate execute rejected; cancellation never allowed afterwards |
| Each manifest page (deletion) | Page writes and progress commit together; failed page rolls back | Retry same cursor; no fabricated missing-row success; immutable original manifest |
| Each manifest page (relationship patch) | Post-image digest and progress commit with patch | Retained counterpart state exactly matches committed post-image; no notifications/capacity changes |
| Each storage page | Known owned IDs only; missing already-deleted blobs are safe retry | Check absence before delete, skip absent blobs, then verify absence; never infer shared ownership |
| Each verification page | Any residual retains fence; no ledger before full success | Authenticated reverify starts full verification, not cursor skipping; unresolved evidence blocks again |
| Verification → ledger/cleanup | Ledger and phase transition atomic | Exactly one ledger entry under retry; no claimed success before staging cleanup |
| Key cleanup / manifest cleanup | Only job-owned technical staging removed | Gate reclosure cannot strand otherwise safe cleanup; schema drift still fails closed |
| Cleanup → terminal/unlock | Staging empty and correct cleanup target; ownership checked | Atomic terminal/unlock, no deadline unlock and no stale runner resurrection |

## Runner and operator checks

- Work bounded by pages/transaction and steps/time per scheduled burst; durable scheduler rather than browser loop.
- Epoch/ownership compare before every scheduled step; pause/retry invalidates stale work.
- Retryable transport/runtime failure distinguished from evidence or schema mismatch; bounded backoff/retry count, sanitized persisted errors.
- Pre-destructive deadline/budget cancellation enters cleanup, never immediate unlock. Post-destructive budget exhaustion retains fence and explicit recovery status.
- Authenticated status contains no aliases, manifest rows, capability values, raw provider errors or copied profile payloads.
- Reverification cannot authorize new deletion targets or expand a confirmed manifest; failures require actual evidence correction, not arbitrary reset.
- Gate reclosure may permit technical cleanup only; no bypass to new destructive work.
- Concurrent controllers and scheduled work cannot double-apply or unlock another owner.

## Evidence boundaries

Actual isolated Convex integration must seed more than 12,600 synthetic rows, run scheduled progression, inject failure/resume and prove final counts/staging/storage/fence/ledger. A disposable local-only gate override is not production activation evidence. Record endpoints and bundle hashes. Tests and local timing do not establish a maximum outage under runtime/provider faults. External legacy send/upload drain, out-of-band writer freeze, genuine exact-commit DCO, preview/release approvals and separate activation approval remain external gates.
