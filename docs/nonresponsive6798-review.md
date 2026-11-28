# Non responsive label review

Scope: Layla6795/6798 plus 6801 clarification. Manual admin-only label, no reason field. Tagged profiles leave the normal Pending review queue/count; the Non responsive filter finds them (including on Pending). Removal restores queue visibility only if underlying status is still pending. All/Approved/Rejected and event waitlist semantics are unchanged.

## Safety and architecture
- Separate additive adminApplicantLabels table, keyed by registration ID; no fields added to public registration projections. Existing profile/history objects remain unchanged.
- Next API verifies existing admin cookie, checks write origin, supplies server-only ADMIN_PASSWORD to Convex. Convex independently rejects missing/wrong secret. Browser never receives that secret.
- Existing admin source is getAll, not paginated. Filter, shown count, CSV and pending dashboard slice operate on the complete registration + label sets; queue exclusion happens before the five-item dashboard slice. Status tabs show global counts, not current search counts, as before.
- No migrations, actual participant changes, backend deployments, email calls, scheduling, matching-guard edits or merges.
- ADMIN_PASSWORD must match between Next and the eventual isolated Convex backend, following the existing revokeApproval authentication pattern.

## Evidence
- 84 tests pass across 14 files (including seven new backend/HTTP/filter tests).
- TypeScript passes; scoped ESLint has no errors, one existing img warning.
- Playwright renders actual ProfilesPageClient/useRegistrations/ProfileDetail against explicit synthetic adapters: 125 applicants, off-first-page label, pending 122 → 123 → 122, label filtering and gender intersection, save failure recovery, notes preservation, desktop/mobile controls. No Convex connection or real data.
- Screenshots: artifacts/nonresponsive/desktop.png and mobile.png (local review artifacts, not committed). Image inspection tool rejected the repository path; browser visibility assertions passed, but no claim of model visual screenshot inspection.
- Impeccable mechanical detector returned no findings. Existing Operate UI preserved; direction inferred from scoped brief, no new design system.

## Review / limitations
- In-thread code review: label mutation only inserts/deletes admin metadata, independent of registrations; repeated apply/remove is idempotent; complete datasets used before queue slicing; permission tests reject unauthenticated/applicant sessions; pending load failures do not masquerade as empty queues.
- Existing public registration query endpoints have broader authorization concerns predating this change. Keeping metadata separate avoids adding label leakage; broad auth retrofit is outside scope.
- Existing getAll/full-set query scalability remains unchanged. This task does not introduce partial-page filtering.
- Preview backend isolation is not provisioned. Hosted preview is UI-review-only under existing fail-closed middleware/provider; do not use real applicants/submissions. Local synthetic harness is functional UI evidence, not a live integration test.
- Release requires explicit review approval and isolated backend verification before any live deployment. No human DCO signoff fabricated.

## Automated review follow-up
- Addressed Codex P2 cross-session staleness: refresh labels on focus/visibility and every 30 seconds while visible; ignore stale read responses superseded by later reads or successful writes. Added synthetic focus/periodic queue count regression test.
- Vercel environment-name inspection confirms isolation credentials exist only for another branch (fix/concise-workbench6146), not this branch. Shared preview configuration has no PREVIEW_BACKEND_ISOLATED flag. Reusing that backend could overwrite another task and is not authorized here; no configuration changed.
