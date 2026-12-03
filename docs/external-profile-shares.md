# External read-only profile shares

One-off applicant 338 only, separate from recipient-bound internal /share links. An operator invokes internal externalProfileShares:issue338 with a fresh SHA-256 tokenHash and explicit ownerConsentConfirmed attestation. Generate 32 cryptographically random bytes outside the backend; only the hash is stored. The bearer goes only to the intended private recipient after release authorization. Server expiry is exactly 604800000 milliseconds after actual issuance, with no configurable lifetime. No public issuance API, manual revoke API/button, settings or sharing dashboard exists. No fabricated recipient is used.

Explicit owner authorization must be obtained before the administrator confirms it. Confirmation applies to this text-only grant; existing security and consent invalidation remain enforced independently. Existing photoSharingPermission is NOT external consent. All photos, storage IDs and media URLs are omitted pending explicit external-photo consent and an expiry-enforcing media design.

The narrow projection is age, gender and prayer commitment only. Free-text fields (including bio, occupation, education and marital status) are deliberately omitted because users may embed contacts or other identifying information. No name, DOB, contact, email, phone, admin notes, payment, edit/login/interest controls, client scripts or third-party resources are sent. Every request rechecks approval, completion, archive/restoration, permanent security retirement, global security cutoff, grant consent/revocation and exact expiry (now >= expiresAt denies).

The HTML route bypasses the application shell to avoid public-client backend connections, analytics and unrelated assets. Both success and unavailable responses use no-store, noindex, no-referrer and a restrictive CSP. Anyone holding a link can view its limited contents until expiry or independent security/consent invalidation; screenshots or information already viewed cannot be recalled. Infrastructure access-log retention must be reviewed before live issuance because paths contain bearer tokens.

## Preview and release boundary

No real applicant link has been issued by this feature work. Preview must use an isolated hosted backend with synthetic records only and no outbound credentials/crons. A preview without verified isolation fails closed. Source-only deployment must exclude privateops, secrets, .env and unrelated work. Live deployment requires separate preview approval and compatible backend deployment; applicant link issuance and private delivery remain separately pending live verification and authorization. Never put real bearers in group chat or send emails as part of this change.

Tests execute backend functions and HTTP handlers for authentication, privacy projection, exact seven-day boundary, owner scoping, archived/restored historical grants and consent. DCO certification for new contributions is not implied by earlier approvals.
