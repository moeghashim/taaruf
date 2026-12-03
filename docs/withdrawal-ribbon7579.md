# Transient interest-withdrawal receipt

The shared male/female applicant portal no longer presents always-visible
withdrawal-budget counts. The confirmation dialog still explains the allowance
when available. The disabled withdrawal control retains its accessible
limit explanation. Confirmation and backend enforcement are unchanged; ordinary
interest withdrawal still asks for no private reason.

After a successful withdrawal, the latest accepted dashboard refresh supplies an
in-memory, polite yellow status ribbon; nothing is written to local/session
storage. Its lifetime is described below. Failed or cancelled actions do not
produce a receipt. Failed refreshes retain the existing saved-but-
refresh-failed recovery message without inventing a count. Request sequencing and
applicant/event binding prevent delayed refreshes from resurrecting a receipt.

## Deliberate data boundary

No backend/API/Convex changes. The existing interest-row DTO does not expose its
event or charged-slot metadata. Membership in the pre-action current-event
submission list proves both; only then does the ribbon show refreshed current-
event counts. A specific returned-slot confirmation additionally requires the
interest to be absent from the refreshed submission list. For other-event,
unmetered, or uncharged interests it says that *any charged slot* was returned,
without borrowing the current event's budget or asserting a slot was charged.
Counts come from the refreshed query, never a local increment. Unknown applicant
identity or an applicant/event change suppresses the receipt entirely.

The ribbon lasts until a foreground dashboard refresh, another action, or remount
(not a short timer that could remove accessible feedback before it is read). Normal
eligibility polling and periodic background status refresh preserve it only while
the applicant and event identities match. This is a receipt of the completed
action, not a persistent live quota meter.

Event participation withdrawal, application deletion and matchmaker withdrawals
are separate flows and are unchanged.

## Verification

- Browser: npx playwright test -c playwright.withdrawal7579.config.ts
- Runtime: npx vitest run src/lib/withdrawal-notice.test.ts src/lib/connection-refresh.test.ts convex/withdrawal.test.ts convex/eventInterestWithdrawals.test.ts
- Types: npx tsc --noEmit
- Targeted ESLint on changed TS/TSX files.

Browser fixtures block nonlocal requests and all unrecognized writes; no live
applicant operations or emails. Both genders at 390px/1440px exercise repeated
success, reload removal, yellow color, polite semantics, contrast and overflow.
Additional cases cover cancellation, failure, refresh failure, unknown event/slot,
account/event changes, late completion races and the accessible limit state.
Screenshots and logs stay under ignored privateops/withdrawal-ribbon7579/.
Manual desktop/mobile render review found the incumbent yellow notice treatment
readable and correctly wrapping. The one requested Impeccable source detector
scan reported no findings, with its explicit regex-only coverage limitation.

Release validation, preview approval, push/PR and production deployment remain
owned by the parent workflow; none were performed here.
