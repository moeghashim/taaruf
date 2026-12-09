# Selected-applicant event access — approval candidate

Implemented the default/selected audience editor, authenticated backend enforcement and safe projections across event listings/direct URLs/enrollment/confirmation/interests/shares, retained number-only history and future receipts, and transactional sensitive receipt/notification send exclusion. No invitations, live participant actions, production deployments, refunds/cancellations/deletions occurred.

Layla7751 approved number-only retained history/receipts; see product-decision and backend/receipt contracts. Admins retain management. Empty selected denies applicant access. Existing events default unchanged. Audience-only saves do not promote waitlists.

## Historical verification before the initial pipeline
- 192 test files / 2,583 tests pass after preserving current PR234 and newly live external-share dependency. Root TypeScript passes.
- Real isolated Convex + Next + Chrome: 20/20 acceptance checks pass at 390/1280 widths, covering selected/unselected both genders, anonymous/admin, default/legacy/empty, direct links/API, same-browser identity change, removal, admin create/search/count/edit/save and retained enrollment/payment snapshots plus reference-only receipts.
- Evidence: privateops/selected7733-runtime/run-4OZtw8/report.json and 12 screenshots (local-only artifacts). Harness binds only loopback with fresh synthetic database, scrubbed environment and outbound denial; all owned processes cleaned.
- Normal production build passed on that earlier composition, with type/lint checks enabled. Independent normal pipeline remains required for publication. No tests/checks waived.

## Important boundaries
- Sensitive event email sends and audience removal serialize transactionally; uncertain provider outcomes retain a guard until verified authenticated reconciliation. No reconciliation UI currently; see receipt contract. Accepted email cannot be recalled or prevented from arriving later.
- Relationship outboxes recheck current access before sending generic relationship notifications; their provider calls do not carry event titles/logistics. They are not covered by the event-receipt guard and already accepted mail cannot be recalled.
- A denied checkout admission withholds its URL and attempts to expire the unissued provider session. Cleanup failure is logged, not hidden as success.
- Screenshot files and automated layout assertions exist; model visual-image inspection was unavailable due media-path restrictions. Do not claim a pixel-level visual review.
- Preview must use an isolated backend. Any automatic hosted frontend preview without verified isolation is UI-only, never permission to submit real data.
- Current integration, certification scope and release authorization follow the [baseline release boundary](selected7733-baseline.md#current-integration-and-release-boundary-2026-12-03); historical evidence here does not validate the latest merge.

## Mixed-version bridge CI repair (2026-12-03)

Legacy reader compatibility and backend-first staging are owned by the [backend contract](selected7733-backend-contract.md) and [route contract](selected7733-route-contract.md). Legacy/V2 sender ownership, historical public-send conversion restrictions and retry limitations are owned by the [receipt contract](selected7733-receipt-contract.md#mixed-version-sender-bridge).

Historical evidence is under privateops/sender-compat and privateops/selected7733-runtime. Current validation and certification requirements follow the baseline release boundary linked above.
