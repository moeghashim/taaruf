# Local synthetic proof — permanent-delete7451

No deployment, production access, actual backend requests, real credentials, email or deletion. Release gate unchanged. Actual production-built React pages; all browser API responses are synthetic, mutations rejected, external HTTP aborted, WebSockets closed. UI boundary proof, not backend erasure certification.

Results (2026-12-01):
- Turbopack production build PASS with localhost Convex and temporary offline font map. Existing warnings only. Production font source unchanged; screenshots use fallback typography, not downloaded production fonts.
- Playwright 4/4 PASS: 1280/390/320 widths and unauthenticated local HTTP. Cancel makes no preview; confirmation obtains blocker without mutation; minimal register shows number + paid/unpaid/unknown, explanatory copy and no horizontal overflow.
- TypeScript and scoped ESLint PASS (empty logs).
- Final integrated suite: **2379 passed / 185 files**. Merge inventory reconciled with reservation blocker (tests not weakened). Final TypeScript, scoped ESLint, production build and 4/4 Playwright passed. See final-tests.log, final-lint.log, final-build.log, final-playwright.log. Earlier concurrent logs retained as intermediate evidence only.

Reproduction: create /tmp/permanent-delete7451-fonts.cjs exporting an explicit CommonJS object mapping these URLs to the string /* offline synthetic font CSS */ (Proxy serialization does NOT work with Turbopack; initial failure retained):
- https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,500&display=swap
- https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&display=swap
- https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap

Commands from checkout:

    NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:37452 CONVEX_URL=http://127.0.0.1:37452 NEXT_FONT_GOOGLE_MOCKED_RESPONSES=/tmp/permanent-delete7451-fonts.cjs npm run build
    ADMIN_PASSWORD=synthetic-deletion ADMIN_TOKEN_SALT=synthetic-salt NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:37452 CONVEX_URL=http://127.0.0.1:37452 NEXT_TELEMETRY_DISABLED=1 npm run start -- --hostname 127.0.0.1 --port 37451
    npx playwright test --config playwright.permanent-delete7451.config.ts
    npx tsc --noEmit
    npx eslint e2e/permanent-delete7451.spec.ts playwright.permanent-delete7451.config.ts
    npm test

Evidence: build.log, build-initial-mock-failure.log, playwright.log, browser-results.json (synthetic API-call attachments), browser/*/{release-stop,minimal-register}.png, server.log, types.log, lint.log, tests-latest.log. No actual Convex server required. Local server stopped after proof.
