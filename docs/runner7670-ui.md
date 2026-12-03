# Durable runner UI — isolated acceptance

Implements `runner7670-api.md` in the existing admin controller. Narrow Operate-mode refinement preserved incumbent styling; task brief substituted for an interview in this subagent. Production gate unchanged/CLOSED; historical eight explicitly excluded. No live calls, deployments, commits or pushes.

## Changes
- `src/app/admin/(shell)/deleted/page.tsx`: server-owned automation copy, runner state/batch/retry/budget/scheduled-at/error visibility; pause, resume, retry saved checkpoint and evidence reverify controls; backend-authoritative cancellation; automatic cleanup wording; explicit global write impact and no hard outage guarantee. Existing typed fingerprint confirmation, discovery, minimal paginated register preserved. No client mutation timer added. Existing transport polls queries only.
- `src/lib/admin-operations.ts`: allowlisted pause/retry/reconcile for authenticated bridge.
- `e2e/permanent-delete7623.spec.ts`: synthetic durable states, page-away recovery, pause/resume/retry/reverify, unresolved evidence retained, no post-transition cancellation, automatic cleanup completion, and responsive overflow assertions.

## Evidence and limits
Chrome headless browser suite: 11/11 PASS, including active/archive closed gate at 1280/390/320px; durable controller at 1280/320px; lost begin recovery and 601-row pagination. `runner7670-ui-evidence/browser.log` and screenshots. Screenshots visually inspected desktop and 320px. Browser API responses entirely synthetic, off-origin requests aborted, WebSockets closed; simulated page-away progress proves UI behavior only, not actual scheduler durability/erasure. Fonts use existing offline fixture; no physical device/Safari proof.

Scoped ESLint passes; mechanical design detector `[]`; diff whitespace clean. Initial TypeScript run blocked solely by concurrently pending backend API additions (runner status fields + pause/retry/reconcile exports). Do not cast away that contract mismatch; parent must run integrated TypeScript after backend lands.

Local fixture launched and stopped after acceptance at 127.0.0.1:37623 using synthetic admin credentials and localhost Convex URLs only. Full temporary screenshots remain `/tmp/runner7670-browser`; selected reviewed screenshots preserved beside this doc.
