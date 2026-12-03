# Final approval status7590

## Historical PR233 baseline
Fresh read-only provider inventory at 2026-12-02T22:26:37Z confirms both www.1plus1match.com and taaruf.vercel.app serve deployment dpl_3D8QgEiizoKfhMaWpB7duUTz1dxJ, source 2c569966805bc2a37e1e32c76d0794ffbfa2995a (PR233), tree d065a0aca6a67d0569f1718b091fe746e6f8dabd. All120 backend module hashes, backend/frontend environment digests and build settings match the PR233 receipt (preserving PR232); no active production deployment. origin/main is older and was not used as baseline. No participant data was read or changed by inventory.

This inventory records the original status work, not the serving baseline for the later integration. See the 2026-12-03 entry in [the integration history](../progress.md) for the PR234/PR236 merge lineage. Validation of that candidate uses PR236 commit `963557dc5c44a6f48d56f400f26bbf584cc1c177` as its baseline; the earlier receipts below do not certify the integrated source.

## Participant status and entrypoints
See the [workflow guide](female-website-interest-flow.md#applicant-final-approval-status) for applicant-facing approval messages, exception precedence and consent provenance. Review tokens enter /dashboard?femaleReview=…&reviewToken=…; /share/[token] is a profile display, not a final-review action surface.

## Refresh and race behavior
Visibility-aware scheduled polling every 10 seconds, with no overlapping scheduled poll reads within each surface, exponential failure backoff up to 60 seconds, and AbortSignal cleanup on unmount. Existing focus refresh remains. Background event refresh preserves PR233 withdrawal receipts. Selected workflow detail refresh does not reload the entire history. Unselected history refresh revalidates the loaded page range without dropping keyed focused controls or resetting pagination. Contact navigation focuses once per selection rather than on every status object. Status-request sequence checks reject stale selection/action results. Async decision prompts recheck in-flight guards before writes.

## Verification interfaces
- Full Vitest suite, app/Convex TypeScript, scoped lint, build and diff checks.
- ops/final7590-runtime.mjs starts a fresh actual loopback Convex backend plus Next UI; uses real applicant session cookies, HTTP handlers and mutations. No mocked approval projections. Tests both genders, male/female event initiators and admin matchmaker introductions; first/second approval, portal/token entrypoints, reload, external counterpart approval with page left focused, double-click one POST, concurrent/retried approvals, one resulting pair match, paused transitions, and actual admin release. Contacts absent before admin release and present afterward. Synthetic fixtures only, scrubbed frontend environment, backend external-action proxy denied, no mail credentials. The pinned official macOS-arm64 backend binary can be supplied with CONVEX_LOCAL_BACKEND_BINARY.
- [e2e/portal-final7590.spec.ts](../e2e/portal-final7590.spec.ts) covers status messages, preserved history pagination/focus, no periodic contact-focus theft, and loading/backoff recovery. It also covers retained final controls for unconfirmed status and decline/defer dispatch for unavailable connections. Network-boundary mocks in these focused UI tests are separate from the real joined runtime suite.
- Backend matrix covers canonical directions and consent provenance, conflicting/missing/reset/archived/restored/legacy states, blocked before own approval, no private blocking-match leakage and admin denial. Poll timer tests cover hidden tabs, nonoverlap, backoff/recovery and abort cleanup.
- Independent read-only review identified recovery, pagination/focus, blocked-before-own-approval and swallowed-failure issues; fixes and regression evidence are recorded in privateops/audit7590/independent-review.md. Final normal gate must re-review repaired source; initial review is not release certification.

## Boundaries
No production deployment, participant mutation, real email, paid hosting, historical migration or human signoff. Source candidate requires fresh exact-source DCO/release approval; PR232/233 certifications do not extend to it. Local runtime evidence is not a hosted preview or CI readiness. Screenshot captures are retained, but model visual inspection was denied by media-path policy; no workaround or visual-review claim. Desktop/mobile DOM visibility, keyboard focus, actual requests and no-overflow assertions are tested. Review the synthetic screenshots through an approved media channel before visual signoff.

Production builds passed with scrubbed environments and loopback-disabled backends: both the default `npm run build` (Turbopack) from a clean exact-source archive and `npx next build` (webpack). An initial reused development build directory hit a Google font resolver error; clean baseline and clean candidate default builds both succeeded. No source/configuration workaround or font change was required.

Final command receipts and exact candidate commit/tree are supplied in the completion package, not inferred from these test descriptions.

## Isolated validation lineage (7597)
Parent explicitly authorized a new worktree/branch from immutable36c4105a79f06375dd5848e734ea2ae7eb3e1035 because native-thread ownership of the original could not be inspected. The original worktree and native processes remain untouched. Its earlier FINAL-PACKET is not evidence for this candidate.

A rendered browser regression reproduced the focus-refresh race on that snapshot: a background read superseded the first foreground read and left history stuck loading. The newest nonaborted list request now owns clearing loading, independent of foreground/background mode. The same test passes after the fix. Replaced the two recently added source-string assertions with browser tests for superseded loading, focus/pagination preservation, and outage backoff/recovery. Full2505 unit tests and12 browser checks passed locally. New pipeline validation must bind its own exact source/evidence; no prior certification is inherited.
