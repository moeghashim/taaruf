# Private participant decision notes

Participants can optionally explain a decline, withdrawal, connection close, pause, or matchmaker “Not proceeding” update. Every existing decision entrypoint uses the same prompt, with Cancel and Skip reason and continue. Empty/whitespace answers never block ending a connection. Text is trimmed and limited to 2,000 characters.

The prompt states: “Your answer is visible only to our admins, never to the other participant. It helps us suggest more suitable profiles in the future.” No automated profiling is performed.

## Coverage
- Both genders in the applicant portal: inbound initial decline, final/bio decline, outbound withdrawal, released connection close and pause.
- Sister-origin shared review component in both /me and /dashboard: brother initial decline, brother final decline, sister final decline. Email review-token entry uses the same authenticated action routes.
- Both matchmaker participants: pre-release withdrawal and post-release Not proceeding follow-up. Existing matchmaker follow-up semantics are unchanged; Not proceeding is not silently converted to a match-status mutation. This feature adds no previously unavailable matchmaker pause/close capability.
- Legacy /share/[token] is read-only apart from view marking; it has no participant decision endpoint to retrofit.
- Admin close/pause does not fabricate a participant answer.

## Privacy and persistence
Private text lives only in the separate privateDecisionNotes table, not in generic interest/match/profile/flow documents, status reasons, notifications or operational email arguments. Each record binds the authenticated author, pair, interest/match where present, action, stage and server time. Distinct actions append; previous reasons are never overwritten. Blank submissions can retain a text-free retry receipt, not a fabricated note.

Only privateDecisionNotes.forSelection reads these records publicly, and it requires the server admin secret. The admin bridge additionally requires its authenticated cookie and same-origin request. Neither a participant session nor a share/review token grants note access. Selected interest and selected match panels display linked history, including reciprocal aliases, with React-escaped text. Generic participant DTOs never query this table.

The note and action commit in the same Convex mutation. Optional client request IDs are actor-scoped, bound to action/target/text, and make exact retries return an acknowledgment without a second action or note. Request identity is held only in memory for failed submissions, cleared after success. No private text is placed in URLs, browser storage, analytics or application logs. Errors do not echo it. Existing consent, quota, availability, role, token and notification checks remain authoritative for new actions.

No historical backfill or invented reasons. The existing bounded legacy merge inventory includes this table and refuses merging a pair with private decision history until separately reviewed, preserving attribution. No migration is executed by this feature.

## Verification scope
Behavioral Convex tests cover both workflow directions and genders, initial/final declines, repeated pause/resume/close, matchmaker withdrawal/follow-up, optional blank, oversized rollback, unauthorized reads/writes, exact retries and absence from generic state/outboxes. Browser tests use synthetic intercepted APIs for both genders at 390px/1440px and cover prompt/skip/cancel/retry, token-review paths, matchmaker paths and escaped admin history. A separate fresh loopback Convex + real Next API test verifies actual atomic insertion, replay, participant response privacy and admin bridge authorization. No real applicant mutations, outbound email or production deployment are part of validation.
