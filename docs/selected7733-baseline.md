# Selected applicant event access — baseline

## Historical starting inventory (2026-12-03)

The following records the starting state, not the current serving deployment or candidate.

Read-only verification at task start:
- origin/main 705862f is NOT live baseline.
- www.1plus1match.com then resolved to READY production deployment dpl_3D8QgEiizoKfhMaWpB7duUTz1dxJ / taaruf-6uiy6ltek-bannaa.vercel.app. Vercel metadata declares source 2c569966805bc2a37e1e32c76d0794ffbfa2995a (PR233), gitDirty=1; metadata alone does not attest exact uploaded tree.
- PR234 was OPEN at 88822423d657d52b2233e29d950c38b2d12fb032. Independent release worker fff49675 reports paused at documentation decisions, no production deployment or lock acquired. Its local DCO certificate cd0822a5161d29b2e4d50421921f089a7ab344bb is tree-equivalent but unpublished. We do not reuse its certification.
- This isolated feature branch starts at PR234 88822423, preserving both PR232 17faf1dc and PR233 2c569966 ancestry (git merge-base verified). No other worktrees, pipeline ownership or locks changed.
- Release worker reports live backend is PR232; backend exact-hash verification remains release responsibility, not assumed from remote main.
- At task start, deployment, live data changes and emails were unauthorized; the later release decision below supersedes the deployment hold.

## Fresh preservation update (2026-12-03 ~10:02 CST)
- Production frontend changed during implementation to READY dpl_3EtvSavaDwL38gu6YnnT72oVgfdU / taaruf-170p00kb5-bannaa.vercel.app, metadata source963557dc5c44a6f48d56f400f26bbf584cc1c177 (external-share release).
- PR234 remote advanced to777de1998c811c0b301440bd9b394ef36501fab4: documentation-only source difference versus88822423.
- Candidate explicitly merged both PR234 current head and live963557dc, preserving all release histories and source. Only merge conflicts were append-only progress entries (both retained) and schema-table audit inventory (union retained all tables). External profile share implementation is unchanged deployed dependency, not newly issued/shared data.
- Reverified merged composition:192files/2583tests and root TypeScript pass; fresh build/runtime follow. No other worktree, lock, release pipeline or deployment was changed by this task.

## Current integration and release boundary (2026-12-03)

The candidate preserves the earlier live PR237 `e04815df2f783637eb0eb1e6f486369335c8f7f2` through merge `0e60b183fac63b946e377c874ce042a319242208`, whose parents are `7bdc5ad13e17ea07fc3e5a057419ce7b7c003ac3` and that PR237 commit. PR236 external shares and the later history, decline, legacy-review and status-refresh controls remain preserved. Review the integrated candidate against `fix/portal-final-status7590-validated` at `ff56437ddfe115cd6cceb75f24f111e9ebebeaf0`, not origin/main or the historical live inventories above.

The latest candidate is merge `a1991b56a1aafc1edc6204b2d88152a084e621e8` (tree `7d13bf4e42b03ddccc575a8bc85af8ade08ea5bd`), with parents `b48c1023b5e26a1e10bd1aeb6a64aa90b02cb7f9` and newly live PR239 `e422678f83b5d23098f5c1d6eed80e28b38bc925`. It preserves PR239's full-profile text and consented-photo proxy, per-request authorization, expiry/revocation and contact redaction alongside selected-event reads, sender guards and admin audience controls. The owner-provided release7937 receipt and independent provider inspection identify PR239 deployment `dpl_4YF2FXFw2EWRHpyaV14Qr9dLDqkV` on both domains; this pass does not independently reverify production. Both progress histories and merge ancestry remain intact.

Layla7871's 2026-12-03 15:29 CST decision, reaffirmed by approval7955, waived personal preview review and authorized release of this feature only after all required normal automated, security, integration, DCO and provider/CI gates pass. The parent release owner alone handles production release; pipeline phases do not deploy. Hosted preview shares the live backend and must not be functionally tested. Do not create or delete dedicated preview capacity. Actual event-audience edits, invitations, real emails, paid capacity and deletion remain unauthorized.

The earlier empty append-only certificate `2e81081a5f2c4fbd2d8eb0faafc03703c33ff40c` covers only Layla7864's five referenced feature commits. The subsequent run `01M8YX1QV8A39T73XJR6R6C81Q` completed green at official-DCO head `b48c1023b5e26a1e10bd1aeb6a64aa90b02cb7f9`, tree `df9e4b91eddfd64aec79089c7274ece29e557fc8`; final attestation7955 covered only its specified `6dab` contribution. Those results predate the PR239 integration. Fresh normal validation is required for the exact merged source, including both features together on an isolated synthetic backend. Prior certificates retain their exact scope; verify official DCO merge handling and do not certify new contributions without explicit authority. This inventory does not claim the merged candidate's gates or production proof have passed.
