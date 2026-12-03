# Isolated validation — delete7623

No live query, mutation, deploy, mail, or publication. PR228 unchanged. UI is REVIEW-ONLY; release stop remains.

## Actual backend
Located existing arm64 binary at `/Users/moeghashim/taaruf/privateops/verify165-local/runtime/convex-local-backend`. Started fresh SQLite/storage in ignored `.local-delete7623`, bound exclusively to 127.0.0.1 ports 37624/37625, beacon disabled. Local CLI uses only `.local-delete7623/backend.env`; no existing database or credentials reused. Initial and executor code pushes succeeded with `--typecheck disable --codegen disable`; this proves runtime deployment compatibility, not TypeScript or erasure completeness.

Imported exactly one synthetic registration (`delete7623@example.invalid`). Actual register query returned []; actual preview returned release + unreviewed-table blockers; actual executor begin rejected with `Deletion release blocked pending independent review`; subsequent query retains synthetic applicant. No erasure claimed. Initial import failed on missing createdAt; corrected fixture succeeded.

## Frontend
Identical package lock verified against permanent-delete7451; node_modules symlink points there (root lock differs). Improved permanent/archival distinction, busy wording, status/register hierarchy and mobile wrapping. Removed legacy erase from admin bridge allowlist and hook: never falls back to one-shot deletion. Existing typed confirmation retained. Executor currently exposes INTERNAL begin/step/execute/cancel only: no authenticated public status/resume contract, so UI explicitly reports unavailable and cannot start/resume.

## Verification
Production build passed (`build-final.log`) with offline font CSS fixture (fallback typography, not production fonts). Earlier build failed while executor index implementation was incomplete; retained initial log. Scoped ESLint passed. Archive placement unit tests 2/2 passed. Browser suite covers active + archived profiles at 1280/390/320, cancel, release blocker, minimal register/no identifying contact details, no horizontal overflow, unauthenticated denial, and typed confirmation mismatch/no legacy fallback. All API responses in browser suite are mocks; external requests aborted and WebSockets closed. Actual backend checks are separate CLI evidence. Screenshots visually reviewed at desktop and 320px.

TypeScript initially passed (`types.log`); later shared-tree check failed in concurrent `convex/deletionExecutorPrivacy7623.test.ts` (`types-final.log`), not UI. Parent must rerun integrated checks after all workers finish.

Run UI: `npm run start -- --hostname 127.0.0.1 --port 37623` with synthetic ADMIN_PASSWORD/ADMIN_TOKEN_SALT and localhost Convex URLs, then `./node_modules/.bin/playwright test --config playwright.permanent-delete7623.config.ts`. Logs and screenshots here.

Final production browser run: **8/8 PASS** (playwright-production.log). Scoped ESLint and diff whitespace check passed. Local frontend and backend stopped after validation; isolated database retained for parent reuse.

## Resumable controller integration (supersedes the earlier unavailable UI)
The public authenticated begin/status/resume/execute/cancel contract is now wired into the admin bridge. Active and archived Delete profile opens a full safety preview. Typed scan confirmation, explicit one-page Continue, ready-only fingerprint-bound final confirmation, cancel/cleanup, and interrupted-job URL recovery are implemented. No automatic mutation loop or legacy erase fallback exists. Technical handles/fingerprints are never rendered in page content; the opaque job handle exists in the status URL and transport. Register remains number + fee only. Recovery currently requires the saved URL/browser history; loss of the begin response before URL navigation requires operator recovery (no active-job discovery endpoint).

Production build passed with the same offline font fixture (`build-controller-final.log`); full TypeScript (`types-controller-final2.log`) and scoped ESLint (`lint-controller-final.log`, one existing image warning) pass. Initial integrated browser run 9/9 passed (`playwright-controller.log`); final layout run has separate `playwright-controller-final.log` and `browser-controller-final/`. Tests mock all API calls and block external traffic. They prove typed mismatch, active/archive placement at desktop/390/320, bounded resume, refresh recovery, ready-only fingerprint, cancellation cleanup, no premature completion, hidden technical page content, minimal ledger, and unauthenticated bridge refusal. Not actual erasure proof. Render checked at desktop and 320px; incumbent admin CSS required explicit grid gaps and native btn classes.

Actual isolated backend restarted on the retained synthetic-only DB. Original local env backed up under ignored `.local-delete7623/backend-original.env`; a new local-only instance secret/key was generated because the prior ephemeral instance secret was unavailable. Env remains localhost-only. Latest code push passed (`backend-push-controller-final.log`); actual public begin was rejected by the unmodified release gate, preview shows release blocker, register is empty, and synthetic applicant remains (`actual-controller-final-*.log`). No gate bypass, live calls, mail, publication or remote deployment.

Final integrated browser layout run: 9/9 PASS; desktop/320px screenshots visually reviewed. Local frontend/backend stopped after checks; retained synthetic DB and localhost config are available for rerun.


## Final discovery and cursor register acceptance
Supersedes browser-history-only recovery above. The UI queries currentJob automatically on a direct /admin/deleted visit and after an uncertain begin response. A Recover interrupted job button opens saved status without rendering technical handles. An uncertain begin disables further starts. All progression remains user-driven, one bounded step; no mutation runs in the background. Lightweight preview has no fingerprint; final ready status remains fingerprint-bound.

Register now requests registerPage in 100-row cursor pages, with Load more and Restart register. Restart aborts/ignores the previous request and clears accumulated rows; a failed request offers restart. It renders only applicant number and $10 fee state. No 500-row client cap. Completed-job ledger updates are available through Restart register.

Production build, full TypeScript and scoped ESLint PASS (build-discovery.log, types-discovery.log, lint-discovery.log). Mechanical design detector reports [] (design-discovery.json). Browser acceptance: **11/11 PASS**, including lost begin response, direct no-history recovery, exactly one begin, 601 rows across seven pages, restart, and desktop/320px wrapping. Screenshots in browser-discovery/ were visually inspected; tests remain synthetic mocked transport with external traffic blocked. Existing active/archive 1280/390/320 and bounded controller/fingerprint/cancel checks also pass. These are not actual erasure claims.

Actual retained localhost backend pushed using only ignored .local-delete7623/backend.env: currentJob returns null (explicit JSON evidence), registerPage returns empty completed page, lightweight preview returns release blocker without fingerprint, begin rejects at unchanged hard release gate, and the one synthetic registration remains. See actual-discovery-*. Backend on 127.0.0.1:37624/37625 and frontend on 127.0.0.1:37623 stopped after acceptance. No live deployment, gate override, mail, or live data access. Synthetic local bridge secret only; real local instance credentials remain ignored.
