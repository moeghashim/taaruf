# Backend contract — selected event access

Receipt claim and validation return `name`, `email`, `eventTitle?: string`, `eventReference: string`, `referenceOnly: boolean`, `registrationStatus: "pending" | "waitlisted"`. Claim additionally returns claimed/key. Send only the **validation result**, never the earlier claim payload. When referenceOnly, eventTitle is absent; render only eventReference (no title/logistics/link). Reference is `Event #<publicEventNumber>`; independent monotonic event number, not applicant number, code, token or capability. Legacy events receive their number transactionally when edited or first receipt claimed. History exposes eventReference for removed audiences, event:null, owned registration statuses/id and canWithdraw only.

Notification validation returns fresh name/email/eventTitle/eventStartsAt/eventLocation/kind and denies removed applicants. Claim/validate are server-authorized; general login tokens confer no event permission. All actual event operations recheck current audience.

Implementation notes:
- Audience list is bounded at 1000 unique existing non-retired applicant IDs. Empty selected denies all applicants, never admins.
- Audience-only edits never promote/expire/mutate enrollments. Removed applicants retain records and self-withdrawal.
- receiptDeliveries.eventTitle remains the original server-only audit snapshot. Sticky referenceOnly ensures retries/validation never project it after removal. Historical sent deliveries remain untouched. Existing reconciliation and profile/status restrictions are retained.
- Legacy default events without a number omit eventReference until edited or receipt-claimed; supported creation/conversion to selected always assigns the number. No migration required.
- Login tokens authenticate only; current event audience is rechecked for actual operations. No code/reference grants access.
- Convex validation and external email-provider invocation cannot be atomic; sender must consume only the freshly validated payload, using reference-only idempotency variant.
- No deployment, live data/email operations, commit or push.
