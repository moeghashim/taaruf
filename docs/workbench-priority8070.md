# Workbench option priority (8070)

Base: deployed 8a908f219c53d858b750accf476e78859c9bcc62. Presentation-only; no backend, styles, counts, filters, option labels, selection state, or action eligibility changes.

## Ordering

Stable partition retains each input row and relative order in both groups.
- Matches: existing workbenchMatchActions returns at least one action. This puts new/reviewing/contact_shared/paused ahead of closed/declined (reset rows are already excluded by existing workbench scoping).
- Interests: not isArchivedInterest, not isResolvedInterest, and canonical workbenchInterestCategory is not closed/declined/withdrawn/contacts_released/blocked_by_active_match. Thus unfinished waiting/review-needed/deferred rows come first; resolved linked conversions, completed/terminal flows, revoked consent and canonical conflicts remain selectable afterward. Missing linked conversions stay reviewable, as the existing resolved predicate requires a valid linked match.
- This is a presentation grouping, NOT new approval/release eligibility. Canonical backend projections and transactional consent/conflict guards remain authoritative. Neither display labels nor initial acceptance infer final consent.

## Validation

- All src/lib tests: 27 files / 264 tests passed; workbench-action component test also passed.
- TypeScript noEmit passed.
- Focused ESLint passed; existing component has only incumbent next/no-img-element warning at line 388.
- Impeccable context allowed incumbent refinement; detector returned []. No new visual surface/context interview was needed; supplied brief and incumbent implementation were the design authority.
- Synthetic Playwright actual /admin/workbench: desktop 1440 and mobile 390. Mixed states/order, counts, event/status/mutual combinations, historical and completed selection, empty filters, keyboard focus/Tab, no horizontal overflow. All HTTP/API fixtures local, external requests/WebSockets blocked, zero mutations and page errors.
- Added keyboard regression checks target Firefox's native selects at both 1440 and 390 viewport widths: Space opens the select, ArrowDown traverses the specified number of options, Enter commits, and Tab leaves focus while preserving selection. Both dropdowns cover the first prioritized option and closed history; interests also cover filtered completed history. Expected IDs come from the synthetic fixture ordering above, independently of the ordering helper. A select that ignores arrow keys, loses historical options, or fails to update React selection must fail these assertions.
- Chromium separately covers layout, focus/Tab, programmatic selection, and emulated touch focus on both selects at width 390. Its programmatic selection is not keyboard evidence. Firefox at width 390 is narrow-screen keyboard coverage, not a claim of an iOS/Android native picker or hardware keyboard test.
- Focused rerun: `PLAYWRIGHT_BROWSERS_PATH="$PWD/test-results/priority8070-browsers" npx playwright test --config=playwright.priority8070.config.ts`. Install the matching local browser binaries first with the same environment variable and `npx playwright install chromium firefox`.
- Review-fix focused run (2026-12-05, macOS): Chromium passed both widths, including emulated touch focus at 390; Firefox failed both widths at the first keyboard selection (expected `m1`, received the placeholder). Keyboard acceptance is still unresolved; the new checks must pass before this requirement can be called verified. Minimal native-select probes also failed with Playwright key input in Chromium, Firefox and WebKit, both headed and headless.
- Native OS input evidence is blocked: `orca` is absent from PATH; built-in computer-use reports `cgWindowNotFound` for the local test browser and its browser access host is unavailable. No waiver or successful native keyboard evidence is claimed.
- Screenshots from the original validation: test-results/priority8070/*/priority-1440.png and priority-390.png, previously visually inspected.

## Release hold

Task-first validation proceeds with an ordinary unsigned commit under the configured OpenClaw identity, followed by no-mistakes review, tests, publication and CI. No human sign-off or DCO certification is authorized: if CI requires certification, stop at the exact resulting SHA for explicit user authorization; never reuse an earlier certificate. AXI home inspection before submission confirmed this branch has no run; the separate applicant-count8049 pipeline remains untouched. Supply the resulting PR and preview for approval before any merge or live deployment. Production mutations and emails remain out of scope. No releasechecks executable or repository-specific releasecheck file was found in this environment.
