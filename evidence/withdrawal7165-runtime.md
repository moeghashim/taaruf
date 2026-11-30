# Task7165 isolated runtime acceptance

Command: `node ops/withdrawal7165-runtime.mjs` (macOS arm64, Node 26.13.1; repository-installed Convex CLI/client). The machine-readable receipt in `withdrawal7165-runtime.json` records the exact source commit, official backend release and SHA256, fresh deployment identity, scenario results, fixture counts and cleanup. Exit status: **0**. This focused acceptance runner does not run the repository suite, lint or static analysis.

## Authorization and isolation

The later Omar7172 “yes”, replying to7171, permits provisioning and loading a separate backend with fake applicants only. Production release remains on hold. No hosted resources or paid services were provisioned.

Before deployment/seeding, the runner creates a fresh unique directory and SQLite path under this worktree, verifies that the database does not exist and that its loopback port is unused, starts a new uniquely named instance, and checks its identity and empty backend environment. It loads a copy of the actual production Convex functions and shared libraries, plus an internal fixture helper confined to that disposable copy. Production functions/schema are unchanged; fixture helpers never enter the production `convex/` tree. After loading, it confirms zero registrations before seeding.

The backend binds to `127.0.0.1:47165` (site port 47166), disables beacons, and routes action fetches and control-plane access to the closed loopback port 1. Child processes receive an explicit environment allowlist, no inherited production secrets, and no real mail/payment keys. The CLI uses explicit local URL/admin-key arguments and an empty disposable env file. A synthetic access-token override prevents reading global Convex credentials; provision-host access is loopback only. The only backend application variable is a synthetic attendance-admin secret. Fixtures use reserved `.example.test` email addresses and synthetic sessions. No real records, emails, production configuration or deployments were used.

## Behavioral evidence

The independent oracle is task7165's literal limit of three new successful withdrawals per applicant/event, with unchanged retries and failures. Requests execute `applicantInterests.submitInterestNumber`, `withdrawOutbound`, `getDashboard`, `respondToInbound`, and `interests.create` on the running Convex backend. The helper only seeds/edits fixtures and queries persisted tables; it does not implement withdrawal logic. Concurrent mutations explicitly bypass the HTTP client's default queue.

For **both male and female applicants**, the runner verifies:

- Counts zero through three and one existing charged-slot refund per success; retries change no persisted state; the fourth attempt leaves all observed tables unchanged.
- A fourth request with its flow removed first rolls back the flow creation attempted inside the production transaction before the quota rejection.
- Concurrent distinct first withdrawals create exactly one ledger row with count two. Distinct near-cap requests admit one success and reject one; interest status, refund markers, flow audits, ledger and charged-slot projection agree. Three concurrent duplicate requests count/refund once.
- Deletion/recreation preserves the exhausted ledger; another applicant and another event have independent allowances.
- Historical withdrawn records neither backfill counters nor count on retry.
- Absent/expired/revoked sessions, wrong ownership, archived participants, unapproved applicants and invalid stages leave all observed persisted tables unchanged.
- Actual event interests entered through each of `admin_entered`, `email`, and `whatsapp` count toward the cap without creating platform slot credit. Four non-event `manual-admin` withdrawals remain excluded.

The actual male Keep Open flow remains withdrawable after submissions close and the event is cancelled; its withdrawal counts/refunds normally. Finally, stopping and restarting the backend against the same SQLite database preserves the entire observed state. The JSON receipt records 380 synthetic registrations across the focused fixtures, not real applicants.

The original warnings were missing runtime evidence, not failing product assertions. Initial runner attempts exposed setup assumptions (environment response shape, omitted shared imports, global active-event selection between fixtures, audit foreign-key naming, and a null dashboard allowance after event cancellation); those were corrected in the runner. No product-code repair was necessary.

## Evidence limits and cleanup

This closes the backend runtime gap using actual local Convex persistence/transactions. It does not claim a hosted preview, a browser connected to this backend, a measured count of internal OCC retries, or production readiness. Existing 24 mocked browser cases remain separate UI evidence at 320/390/1280px. No full-suite rerun was performed in this phase.

The runner awaits backend shutdown, removes its downloaded binary, database, storage, logs and copied backend, verifies the temporary directory is absent, and verifies the port no longer responds. Only the reusable runner and credential-free evidence remain. Review, docs/lint gates, guarded preview approval, publication, remote CI and new human DCO certification for final hashes remain owned by the outer pipeline. The backend-first/frontend-next rollout and rollback retaining counters remain unchanged.
