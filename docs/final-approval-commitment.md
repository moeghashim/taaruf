# Final approval commitments

A final-approval click opens an inline warning; only **Confirm final approval** submits consent. Cancel does not change a connection. Each participant commits independently: their confirmation reserves their choice immediately, without waiting for the other person. It does not authorize contact disclosure.

The selected connection remains available for the other participant to finish their own confirmation. Other connections remain recorded, with bio/photo review, acceptance and final approval unavailable; held approval reminders are suppressed. Participants see neutral unavailable/no-response-needed copy, not the identity or reason for another person’s choice. Admins retain audit and private decision history.

An applicant can close their committed connection before contact release with a mandatory reason visible only to admins. Closing ends that connection; it does not delete the account, refund a submission slot, consume a withdrawal, or automatically select another person. Pausing an active connection retains its commitment.

A held connection may be explicitly reopened only when both people are available and neither retains a commitment, including to that same connection. Reopening preserves an existing pause until separately resumed. Current-cycle final approvals must be given again; earlier audit history is retained before approvals are cleared or replaced. No automatic fallback matches or approval propagation are authorized.

## Accounting and privacy

Existing submission limits and withdrawal counters remain unchanged. Holds and commitment closures neither mint slots nor reset counters. No historical consent is migrated into commitments. Before first contact disclosure, both participants must give fresh reservation-backed final consent, including for unreleased legacy matches; already-released disclosure history is preserved.

New connection photo delivery is session-authenticated; bearer profile shares use their exact share capability. Both reauthorize every fetch and return private/no-store image bytes, never storage URLs. Previously downloaded content cannot be recalled. Previously issued raw storage URLs remain accessible until the originals are removed: revocation is incomplete until the separately approved production migration below is completed. This is a release prerequisite, not a policy exception.

### Exposed asset migration prerequisite

Prepare an exact manifest of old storage IDs, SHA-256, content types, owners, ordered registration photo references, signup image ownership claims, and any profile-copy audit references. Include every reference to each asset, reject ambiguous ownership or changed references, and record replacement IDs and hashes in a restricted migration audit. No production operations are authorized here.

After separate approval of that manifest, copy each original to a fresh private delivery location, verify identical bytes/content type, and atomically replace all current ownership and ordered photo references using compare-and-set against the manifest. Preserve registration IDs, interests, shares, consent, quotas and audit history. Historical audit IDs remain historical; retain an explicit old-to-new mapping. Then delete each exposed original and verify its saved raw URL fails while authorized proxy delivery still returns identical bytes. A copy, reference update, or proxy denial alone does not prove revocation. Do not mark an asset complete until original deletion and raw-URL denial are evidenced. Any failed or drifted entry blocks release and requires reconciliation; never delete an original before all current references and ownership are verified.

Synthetic storage fixtures exercise copy, hash preservation, ownership/reference replacement, original removal and subsequent authorized/held share resolution. They do not certify production raw-URL revocation. Production migration, exact manifest approval, isolated preview acceptance and release approval remain outstanding.

## Release boundary

This feature requires independent no-mistakes validation and an isolated functional preview before approval. Neither a frontend build nor mocked browser checks establish backend acceptance. Do not deploy to the live Convex backend to make a preview work. No production migration, applicant-data edits, real emails, or human certification are authorized by implementation approval.
