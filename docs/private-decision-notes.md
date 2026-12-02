# Private participant decision notes

Participants must give a nonempty reason for every decline, connection close, pause, or matchmaker “Not proceeding” update. Every covered decision entrypoint uses the same prompt, with Cancel and Continue with reason. Continue is disabled for empty/whitespace answers; HTTP and Convex boundaries also reject them. Text is trimmed and limited to 2,000 characters. Regular and matchmaker withdrawals are excluded: no reason prompt, requirement, note or decision receipt; their existing lifecycle, retry and quota semantics remain unchanged.

The prompt states: “Your answer is visible only to our admins, never to the other participant. It helps us suggest more suitable profiles in the future.” No automated profiling is performed.

## Coverage
- Both genders in the applicant portal: inbound initial decline, final/bio decline, released connection close and pause. Outbound withdrawal proceeds without a reason.
- Sister-origin shared review component in both /me and /dashboard: brother initial decline, brother final decline, sister final decline. Email review-token entry uses the same authenticated action routes.
- Both matchmaker participants: post-release Not proceeding follow-up requires a reason; pre-release withdrawal does not. Existing matchmaker follow-up semantics are unchanged; Not proceeding is not silently converted to a match-status mutation. This feature adds no previously unavailable matchmaker pause/close capability.
- Legacy /share/[token] is read-only apart from view marking; it has no participant decision endpoint to retrofit.
- Admin close/pause does not fabricate a participant answer.

## Privacy and persistence
Private text lives only in the separate privateDecisionNotes table, not in generic interest/match/profile/flow documents, status reasons, notifications or operational email arguments. Each record binds the authenticated author, pair, interest/match where present, action, stage and server time. Distinct actions append; previous reasons are never overwritten. Blank submissions are rejected atomically, including on retries; no action or note is committed.

Only privateDecisionNotes.forSelection reads these records publicly, and it requires the server admin secret. The admin bridge additionally requires its authenticated cookie and same-origin request. Neither a participant session nor a share/review token grants note access. Selected interest and selected match panels display linked history, including reciprocal aliases, with React-escaped text. Generic participant DTOs never query this table.

The note and action commit in the same Convex mutation. Client request IDs are actor-scoped, bound to action/target/text, and make exact retries return an acknowledgment without a second action or note. Request identity is held only in memory for failed submissions, cleared after success. No private text is placed in URLs, browser storage, analytics or application logs. Errors do not echo it. Existing consent, quota, availability, role, token and notification checks remain authoritative for new actions.

No historical backfill or invented reasons. The existing bounded legacy merge inventory includes this table and refuses merging a pair with private decision history until separately reviewed, preserving attribution. No migration is executed by this feature.

## Verification scope
Behavioral Convex tests cover both workflow directions and genders, initial/final declines, repeated pause/resume/close, matchmaker withdrawal exclusion/follow-up, required-reason rejection, oversized rollback, unauthorized reads/writes, exact retries and absence from generic state/outboxes. Browser tests use synthetic intercepted APIs for both genders at 390px/1440px and cover prompt/blank rejection/cancel/retry, token-review paths, matchmaker paths and escaped admin history. A separate fresh loopback Convex + real Next API test verifies actual atomic insertion, replay, participant response privacy and admin bridge authorization. No real applicant mutations, outbound email or production deployment are part of validation.

## Required-reason coverage matrix

The independent oracle is the Omar7547/7549 correction: require reasons and exclude withdrawals. These regressions reject the previously accepted blank reason and previously persisted withdrawal note.

This matrix describes executable regression coverage, not a claim that the current source has passed the outer test gates. Earlier optional-reason/withdrawal-note evidence does not certify this corrected scope.

| Entry point | Participants / stages | Required behavior | Coverage |
| --- | --- | --- | --- |
| Regular interests | Brothers and sisters; initial and final/bio decline | Reject missing, empty and whitespace reasons; save trimmed reason atomically; exact retries preserve one note | Convex decision tests, HTTP boundary tests, desktop 1440 / mobile 390 prompt tests |
| Sister-origin review, including email/token entry | Brother initial/final, sister final; both portals share the review component | Same required reason, Cancel, privacy and retry behavior | Convex decision tests, HTTP boundary tests, token-review desktop/mobile tests |
| Released connection | Both participants and both interest directions; pause and close | Required reason; pause receipts survive accepted no-op, resume and closure; resume needs no reason | Convex decision tests, HTTP boundary tests, desktop/mobile prompt tests |
| Matchmaker follow-up | Both participants; Not proceeding | Required reason, append history, preserve follow-up semantics and other participant response | Convex matchmaker tests, HTTP boundary tests, desktop/mobile tests |
| Regular withdrawal | Both genders; outbound before release | No prompt or note; preserve withdrawal quota/refund and retry rules | Convex withdrawal exclusion and existing event withdrawal tests, HTTP boundary tests, desktop/mobile tests |
| Matchmaker withdrawal | Both participants; before release | No prompt or note; preserve lifecycle and retry rules | Convex matchmaker tests, HTTP boundary tests, desktop/mobile tests |
| Other actions | Accept, approve, confirm, resume, other follow-up statuses, admin lifecycle | No participant reason required or fabricated | Existing lifecycle tests and shared scope tests |

All note-bearing actions retain the exact privacy assurance, 2,000-character limit, actor-scoped replay protection, admin-only reads and escaped admin display. Invalid input must not change lifecycle state, quotas, history, notifications or counterpart responses. Browser coverage uses intercepted synthetic APIs; it is not a full real-backend browser test. No deployment or real applicant operations are authorized by this review.
