# Selected-applicant event access — approval candidate

Implemented the default/selected audience editor, authenticated backend enforcement and safe projections across event listings/direct URLs/enrollment/confirmation/interests/shares, retained number-only history and future receipts, and transactional sensitive receipt/notification send exclusion. No invitations, live participant actions, production deployments, refunds/cancellations/deletions occurred.

Layla7751 approved number-only retained history/receipts; see product-decision and backend/receipt contracts. Admins retain management. Empty selected denies applicant access. Existing events default unchanged. Audience-only saves do not promote waitlists.

## Verification before pipeline
- 192 test files / 2,583 tests pass after preserving current PR234 and newly live external-share dependency. Root TypeScript passes.
- Real isolated Convex + Next + Chrome: 20/20 acceptance checks pass at 390/1280 widths, covering selected/unselected both genders, anonymous/admin, default/legacy/empty, direct links/API, same-browser identity change, removal, admin create/search/count/edit/save and retained enrollment/payment snapshots plus reference-only receipts.
- Evidence: privateops/selected7733-runtime/run-4OZtw8/report.json and 12 screenshots (local-only artifacts). Harness binds only loopback with fresh synthetic database, scrubbed environment and outbound denial; all owned processes cleaned.
- Normal production build passes on the final merged composition, with type/lint checks enabled. Independent normal pipeline remains required for publication. No tests/checks waived.

## Important boundaries
- Sensitive event email sends and audience removal serialize transactionally; uncertain provider outcomes retain a guard until verified authenticated reconciliation. No reconciliation UI currently; see receipt contract. Accepted email cannot be recalled or prevented from arriving later.
- Relationship outboxes recheck current access before sending generic relationship notifications; their provider calls do not carry event titles/logistics. They are not covered by the event-receipt guard and already accepted mail cannot be recalled.
- A denied checkout admission withholds its URL and attempts to expire the unissued provider session. Cleanup failure is logged, not hidden as success.
- Screenshot files and automated layout assertions exist; model visual-image inspection was unavailable due media-path restrictions. Do not claim a pixel-level visual review.
- Preview must use an isolated backend. Any automatic hosted frontend preview without verified isolation is UI-only, never permission to submit real data.
- Fresh exact-source review/DCO/approval required; prior PR232/233/234 certification is not reused for this feature. Production remains gated.

## Mixed-version bridge CI repair (2026-12-03)

Legacy queries remain default-only; private reads use Fresh mutations. The seven legacy sender endpoints coexist with distinct V2 endpoints and cannot alter V2 ownership. Legacy public-send history permanently prevents conversion to selected; create a new selected event instead. No historical backfill, automatic invitation or operational write is required.

Old default senders remain usable, while the new frontend fails closed on retry/force of existing legacy ledger rows. This intentional limitation avoids unsafe takeover by tokenless callbacks. Newly created selected events use V2 and fresh final payloads normally. Backend-first staging and forward-only backend rollback floor are documented in the backend contract.

Fresh evidence is under privateops/sender-compat and privateops/selected7733-runtime; prior exact-tree test counts are historical only. The append-only DCO certificate covers exactly 205757c7ffacd61cb11995fb473efbd74dd0c94a and 8b2344ac193467d9a36ef03f7bd6119d91a47334. New sender changes need their own exact-source approval/certification. No push, deploy, provider mail or live-data write occurs in this CI phase.
