# Final approval commitments

A final-approval click opens an inline warning; only **Confirm final approval** submits consent. Cancel does not change a connection. Each participant commits independently: their confirmation reserves their choice immediately, without waiting for the other person. It does not authorize contact disclosure.

Other connections remain recorded, with bio/photo review and acceptance unavailable. Participants see neutral unavailable/no-response-needed copy, not the identity or reason for another person’s choice. Admins retain audit and private decision history.

An applicant can close their committed connection before contact release with a mandatory reason visible only to admins. Closing ends that connection; it does not delete the account, refund a submission slot, consume a withdrawal, or automatically select another person. Pausing an active connection retains its commitment.

A held connection may be explicitly reopened only when both people are available. Current-cycle final approvals must be given again; earlier audit history is retained. No automatic fallback matches or approval propagation are authorized.

## Accounting and privacy

Existing submission limits and withdrawal counters remain unchanged. Holds and commitment closures neither mint slots nor reset counters. No historical consent is migrated into commitments.

New photo delivery must be authenticated and reauthorized on each fetch with private/no-store responses. Previously downloaded content cannot be recalled. Previously issued direct storage bearer URLs are a separate legacy limitation: this feature does not delete or rotate real stored assets.

## Release boundary

This feature requires independent no-mistakes validation and an isolated functional preview before approval. Neither a frontend build nor mocked browser checks establish backend acceptance. Do not deploy to the live Convex backend to make a preview work. No production migration, applicant-data edits, real emails, or human certification are authorized by implementation approval.
