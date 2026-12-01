# Blocked interests in the admin workbench

The Interests status filter includes **Blocked by active match**. This is a read-only presentation category, not a stored interest status. Blocked rows remain in All and are excluded from their ordinary stored-status bucket, including Queued, Active, New, Deferred or Converted to match. Event, mutual-only and matchmaker scopes are applied before category counts; availability remains global.

The authorized admin review payload supplies blockedByActiveMatch independently of review-stage validation, so a missing linked flow does not conceal an availability block. The projection calls the existing hasBlockingMatch helper (both participant indexes, pointer safety, private-draft/reset/paused exceptions and bounded-history behavior). It intentionally retains that helper's conservative stale-pointer/overflow behavior; it does not change matching enforcement. Terminal interests, terminal flows and completed linked matches are not reclassified.

The existing canonical label is retained. stageLabel preserves the underlying review stage when the legacy label includes availability/queue text; otherwise the label itself supplies the review/error stage. No approval is inferred from stored queued/active status. Actions, contact release, consent checks and stored state are unchanged.

Older backend payloads without the field retain ordinary buckets; deploy the compatible read-only backend only after exact-source release approval. Preview API access stays disabled unless an isolated backend is explicitly configured. Local browser tests use synthetic responses and block all external HTTP, all API writes and WebSockets. No production mutation or notification is part of validation.
