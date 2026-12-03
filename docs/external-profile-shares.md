# External read-only profile shares

Separate from recipient-bound internal /share links. An authenticated same-origin admin POST to /api/admin/external-profile-share with action issue, ownerRegistrationId, ownerConsentConfirmed true and optional lifetimeMs creates a 256-bit random bearer link. The backend stores only SHA-256, starts expiry at actual issuance, defaults to seven days, and rejects longer or nonpositive lifetimes. Keep the returned id for action revoke. There is deliberately no recipient registration or fabricated identity.

Explicit owner authorization must be obtained before the administrator confirms it. Confirmation applies to this text-only grant; revoke withdraws consent and access permanently. Existing photoSharingPermission is NOT external consent. All photos, storage IDs and media URLs are omitted pending explicit external-photo consent and an expiry-enforcing media design.

The narrow projection is age, gender and prayer commitment only. Free-text fields (including bio, occupation, education and marital status) are deliberately omitted because users may embed contacts or other identifying information. No name, DOB, contact, email, phone, admin notes, payment, edit/login/interest controls, client scripts or third-party resources are sent. Every request rechecks approval, completion, archive/restoration, permanent security retirement, global security cutoff, grant consent/revocation and exact expiry (now >= expiresAt denies).

The HTML route bypasses the application shell to avoid public-client backend connections, analytics and unrelated assets. Both success and unavailable responses use no-store, noindex, no-referrer and a restrictive CSP. Anyone holding a link can view its limited contents until expiry/revocation; screenshots or information already viewed cannot be recalled. Infrastructure access-log retention must be reviewed before live issuance because paths contain bearer tokens.

## Preview and release boundary

No real applicant link has been issued by this feature work. Preview must use an isolated hosted backend with synthetic records only and no outbound credentials/crons. A preview without verified isolation fails closed. Source-only deployment must exclude privateops, secrets, .env and unrelated work. Live deployment requires separate preview approval and compatible backend deployment; applicant link issuance and private delivery remain separately pending live verification and authorization. Never put real bearers in group chat or send emails as part of this change.

Tests execute backend functions and HTTP handlers for authentication, privacy projection, exact seven-day boundary, revocation, archived/restored historical grants and consent. DCO certification for new contributions is not implied by earlier approvals.
