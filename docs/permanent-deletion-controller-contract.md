# Permanent deletion controller contract

- preview is a lightweight identity/gate/confirmation check, not inventory authorization. It returns confirmation, blockers, applicantNumber, feeStatus and target photo count. No fingerprint is returned. Complete dependency safety is checked by the write-fenced manifest before ready.
- erase retains its old argument signature but permanently throws; use begin/resume/status/execute/cancel. The production release gate remains closed.
- currentJob({adminSecret}) returns null or {jobId}, read from the global maintenance singleton. Query on admin screen mount and after uncertain begin failures, regardless of browser history. Feed this operational ID to status. It remains present during cancellation cleanup; drive resume until terminal completion releases the fence.
- status is unchanged: ready fingerprint belongs to the manifest. Operational IDs are admin-only; never render private manifest/identity data into the ledger.
- registerPage({adminSecret,paginationOpts:{cursor:null|string,numItems:number}}) returns {page,isDone,continueCursor}. Page rows contain only applicantNumber and feeStatus. Server caps pages at 100. Use Convex pagination or explicitly follow continueCursor until isDone. Legacy register remains compatible below 501 rows and explicitly instructs larger clients to use registerPage rather than silently truncate.
