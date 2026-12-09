# Workbench ribbons (Omar7235)

The existing Operate design, fonts, tokens and profile comparison are retained. Interests precede Matches; each has its own status and selected record. Shared event changes clear both selections. Status filtering hides an out-of-filter selection without mutating records. Complete paginated interests/matches supply counts; no client truncation. Historical context remains available under native details disclosures.

## Dropdown ordering

Both dropdowns place unfinished work before history, retaining every row and the original relative order within each group. Matches with at least one existing `workbenchMatchActions` action come first: new, reviewing, contact-shared and paused matches precede closed and declined history; existing scoping excludes reset rows.

Interests come first only when neither `isArchivedInterest` nor `isResolvedInterest` applies and the canonical `workbenchInterestCategory` is not closed, declined, withdrawn, contacts-released or blocked-by-active-match. Unfinished waiting, review-needed and deferred interests precede resolved linked conversions, completed or terminal flows, revoked consent and canonical conflicts. A conversion whose linked match is missing remains reviewable. Historical rows remain selectable.

Grouping preserves filters, counts, labels and selection state. Native selects remain in use. This presentation rule does not grant approval or contact-release eligibility; canonical backend projections and transactional consent/conflict guards remain authoritative.

For interest categories, see [workflow progress](workbench-progress7525.md) and the [active-match blocker override and review-stage display](workbench-blocked-interests.md).

Selected interests and matches also show [private participant decision history](private-decision-notes.md#privacy-and-persistence).

Matchmaker matching is a virtual source filter, not an event: only unlinked admin-suggested/admin-recommendation matches qualify. It includes private introductions and subsequent matches. Orphaned event links are not matchmaker introductions. Named events still require valid reciprocal match/interest provenance.

Interest stage and waiting party consume the existing canonical workbenchReview projection through workbenchInterestLabel; initial acceptance never becomes final approval in this UI. Sister requester sharing uses the existing female workflow endpoint and its authorization. Initial sharing eligibility remains distinct from global joining/contact-release eligibility.

## Action semantics

- Unlinked open interest: Close interest is confirmed administrative closure. The existing mutation now synchronizes its flow and writes an admin_closed audit event; it never records a participant decline. Existing closed retries are no-ops. Linked/converted interests must use their official match operation. Declined/withdrawn records cannot be relabeled closed.
- Match before disclosure: existing Share contacts gate; Decline match explicitly records admin_declined, not a participant decision. Private matchmaker drafts retain invitation/presentation controls and the same admin-decline meaning.
- Match after disclosure: Pause or Close; already paused has Close and existing Resume. Prior disclosure evidence survives closure. Legacy prerelease pauses retain Resume and admin Decline rather than pretending contacts were shared.
- Backend permission, consent/final approval, contact details and single-active-match checks remain authoritative. UI menus do not broaden backend authorization or change other admin surfaces' legacy transition policy.
- No slot return, refund, withdrawal budget mutation, automatic approval, production email or production deployment. Existing match closure queue promotion remains existing semantics. No new share revocation or delivery-cancellation policy is invented.

## Verification and limits

Full synthetic Vitest suite: 2321 tests / 178 files passed. Includes 19 new real Convex mutation admin-close tests plus existing consent/withdrawal/lifecycle regression coverage. Browser fixture exercises 1005 interests, independent selections/statuses, sister-to-brother direction, virtual source scope, destructive confirmation cancellation and exact admin mutation, mobile/desktop overflow and retry. All browser API writes are intercepted; no real records or emails. Manual Impeccable detector: no findings.

Hosted acceptance requires a separately authorized, verified isolated synthetic backend and an authenticated hosted frontend connected only to it. The latest validation leaves the hosted frontend acceptance unverified: completing it requires explicit cost authorization or an accessible no-cost isolated frontend target. Existing preview middleware remains fail-closed; a UI-only deployment is not full hosted acceptance. DCO certification must cover exact new source contributions, never inherit an older certificate.

Fresh read-only baseline 2026-11-30T22:46:59.968Z: both live aliases at ec2eb9660a08a4d99a49f31fa5ef30228c21833f, dpl_GJo6PJq4yQsNEnzGWKwjkZamuAPb. Backend hashes exactly match withdrawal7183 receipt. Integration base e98158b1dc01dbcfb3ea23efa7d13e820441d663 preserves PR220/221/222; origin/main is older and not the release base.

## Review corrections

Legacy disclosure evidence already validated by the complete admin interest scan now travels into the shared workbench match projection, including evidence from reciprocal flows. Paused timestamp-only legacy matches retain Close instead of administrative Decline; an explicit pending gate still takes precedence. Both ribbons retain selected zero-count statuses when event or mutual scope changes. Safety warnings remain visible while historical context is collapsed, action results are announced, and ordinary match details show the canonical linked-interest review stage or an explicit unavailable message. Browser regression assertions cover those behaviors and scroll to the document top before desktop/mobile full-page captures.
