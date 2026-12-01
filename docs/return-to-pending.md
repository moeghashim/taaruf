# Return application to pending review

Admin profile detail has an explicit **Return to pending** action for rejected and approved applications. **Approve profile** is still a separate intentional action; pending profiles retain approve/reject controls. Archived and security-retired profiles cannot be returned through either supported mutation entry point.

The existing authenticated /api/admin/revoke-approval endpoint and registrations.revokeApproval function are retained for old clients, now handling rejected-to-pending as well as approved-to-pending. registrations.updateStatus(pending) uses the same guarded helper. No API allowlist expansion is required.

In one transaction the action cancels unattempted pending rejection/approval notices, holds attempted/in-flight work for reconciliation, appends a private adminApplicationStatusAudits row, and changes only the application's status to pending. Repeating an already-pending action is a no-op. No welcome notice is queued. Previously accepted receipts, attempts, payloads and provider IDs remain intact. Existing dispatcher checks and late acceptance reconciliation are reused; mail already sent or in flight cannot be recalled. Re-rejecting a safely cancelled unattempted notice starts a fresh grace period, per existing policy.

No matches, interest history, contacts, payment state, event enrollments, archive state, security retirement, public applicant numbers or admin notes are rewritten. Existing status-based eligibility/privacy guards continue to apply; returning to pending does not undo already-shared contacts or reopen historical decisions. The additive audit table is included in the existing complete merge-dependency inventory without changing merge policy.

Baseline: verified both serving frontend domains at 4696a6fedcda933657f872299121a4c456b97abd after restored Vercel access. Local tests use synthetic in-memory records or intercepted browser requests. No real applicant status changes or emails.

Release is preview-gated. Backend/schema changes require an approved matching backend release; an ordinary frontend preview alone is UI-review-only, not permission to click actions against live data. Isolated hosted behavioral verification for the combined PR225/PR226 release is recorded in the private `privateops/release225226-7438/hosted-proof.json` artifact for hip-capybara. Keep that evidence private. Publication remains preview-only; verification does not authorize production deployment.
