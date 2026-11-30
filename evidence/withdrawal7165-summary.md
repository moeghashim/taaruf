# Withdrawal UI proof

- 24/24 mocked Chrome browser tests passed: 320, 390, 1280px × male/female × counts 0–3.
- Verified count/remaining, disabled limit explanation, inherited fonts, no horizontal overflow, confirmation cancellation (no write), one confirmed write, returned slot after success, concurrent-limit HTTP409 refresh and clear error.
- All API responses synthetic; non-local traffic and WebSockets blocked. No live/backend writes.
- 23/23 applicant interests API route tests passed, including safe withdrawal-limit conflict mapping.
- TypeScript noEmit, targeted ESLint, git diff --check passed; Impeccable detector returned [].
- Screenshots visually reviewed at mobile and desktop sizes; current-event text padding corrected and browser suite rerun successfully.
- JSON report: withdrawal7165-results.json; screenshots: withdrawal7165/*/*.png.
- Existing visual design retained using assigned brief as the subagent design direction; no font changes.

Run local dev on port 37165, then `node_modules/.bin/playwright test -c playwright.withdrawal7165.config.ts`.

## Additional actual backend evidence

The separately authorized local Convex runtime acceptance now passes; see [runtime evidence](withdrawal7165-runtime.md) and `withdrawal7165-runtime.json`. This is separate from the mocked browser checks above. Production remains on hold.
