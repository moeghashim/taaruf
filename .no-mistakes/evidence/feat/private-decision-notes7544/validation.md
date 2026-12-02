# Private decision notes validation

Oracle: Omar7547/7549 require reasons and exclude withdrawals; R1 requires actor-scoped exact pause receipts after accepted no-op, resume and closure. Original intent supplies privacy, linkage, history and text limits.

The retained runtime-harness.mjs executed actual Convex source in a fresh pinned official loopback backend with synthetic applicants. runtime.json records persisted-state checks, actual Next HTTP authorization checks and real Chrome actions through Next and Convex. It passed and stopped/deleted the database and backend. Copy the harness into a repository-local scratch directory to rerun with project dependencies and an isolated Next server on 3754.

Next environment: CONVEX_URL=http://127.0.0.1:47165 NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:47165 ATTENDANCE_ADMIN_SECRET=withdrawal-test-only ADMIN_PASSWORD=synthetic-admin ADMIN_TOKEN_SALT=synthetic-salt NEXT_TELEMETRY_DISABLED=1. Command: npm run dev -- --hostname 127.0.0.1 --port 3754. No project env files or provider credentials were used; backend outbound action fetches were blocked by a closed loopback proxy.

The 37 checked-in Playwright scenarios passed. They intercept APIs and supply supplemental UI evidence only. Screenshots are under browser/. Real-backend screenshots use live-prompt-* names. Real browser flows covered both interest directions, initial/final declines and pause/close at 390px and 1440px, including token review routes. Matchmaker and withdrawal UI checks intercepted APIs; actual mutations separately ran against the fresh backend.

The targeted Vitest command in targeted-tests.log passed all 69 checks after repairing a cross-interest replay fixture missing required visibility.

Visual inspection caught near-white privacy assurance text on white (privacy-copy-before.png). The prompt now uses foreground text; the browser regression requires WCAG normal-text contrast >=4.5:1. Final live-prompt-male-origin-initial-390.png shows the correction. All live prompts also checked computed foreground color. live-admin-history.png shows actual admin-authenticated stored history, including escaped script-like text without execution.

No linter, formatter, static analysis, complete test suite, production deployment, push, PR or CI phase ran. npm ci materialized project dependencies. Disposable servers were stopped; scratch files, backend binaries, database and Next cache were removed. Remaining intentional changes: prompt contrast fix, browser contrast assertion, valid replay fixture.
