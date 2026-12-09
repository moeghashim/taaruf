# Applicant event history UI contract — Layla7751 resolved

- `src/app/me/page.tsx` accepts `history[].eventReference?: string`, supplied by the backend as `Event #<publicEventNumber>`. For removed audiences the backend must return `event: null`, the safe reference, owned statuses/record ID and `canWithdraw` only, per selected7733-backend-contract.md.
- Hidden event history renders the provided reference as plain heading text, generic “Details unavailable”, owned registration/attendance statuses, and the existing authorized self-withdrawal control. No event title, date, location, code, allowlist, internal ID, or event link is rendered. No numbering is inferred from IDs, applicant numbers, or array positions. Missing legacy references fall back to “Event registration”.
- Existing global logistics/eligibility restrictions continue hiding event metadata, including cached metadata, while permitting the explicit safe reference. Visible authorized event history retains its existing title/logistics.
- Self-withdrawal remains server-gated by `canWithdraw`, disabled while busy or event state is stale, and uses the existing owned registration ID action and confirmation (including no refund request). No registration/payment mutation or automatic withdrawal was added.
- Admin audience copy now explicitly permits removing existing participants, explains reference-only subsequent history/receipts, preserves registrations/payments/waitlist entries, and clarifies that delivered emails are unchanged.

## Local synthetic evidence

`npx vitest run src/app/me/event-history.test.ts src/components/admin/events/event-audience-editor.test.ts src/app/me/decline-reassurance.test.ts`: 25 tests passed across 3 files. New history tests render the actual dashboard with synthetic state and verify hidden/visible data, stale snapshot exclusion, restrictions, safe missing-reference fallback, withdrawal freshness/permission controls, and owned status retention. Audience tests render the actual editor explanatory copy. This is SSR synthetic coverage, not browser interaction or deployed runtime proof.

Impeccable context and clarify/craft-floor guidance used; task brief substituted for a design interview in this subagent. Incumbent UI/layout preserved. Mechanical detector on both edited UI files returned `[]`. No browser visual or live backend runtime pass claimed. No live data, email sends, deployment, commit, or push performed.
