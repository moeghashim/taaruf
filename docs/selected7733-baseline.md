# Selected applicant event access — baseline

Fresh read-only verification 2026-12-03:
- origin/main 705862f is NOT live baseline.
- www.1plus1match.com currently resolves to READY production deployment dpl_3D8QgEiizoKfhMaWpB7duUTz1dxJ / taaruf-6uiy6ltek-bannaa.vercel.app. Vercel metadata declares source 2c569966805bc2a37e1e32c76d0794ffbfa2995a (PR233), gitDirty=1; metadata alone does not attest exact uploaded tree.
- PR234 remains OPEN at 88822423d657d52b2233e29d950c38b2d12fb032. Independent release worker fff49675 reports paused at documentation decisions, no production deployment or lock acquired. Its local DCO certificate cd0822a5161d29b2e4d50421921f089a7ab344bb is tree-equivalent but unpublished. We do not reuse its certification.
- This isolated feature branch starts at PR234 88822423, preserving both PR232 17faf1dc and PR233 2c569966 ancestry (git merge-base verified). No other worktrees, pipeline ownership or locks changed.
- Release worker reports live backend is PR232; backend exact-hash verification remains release responsibility, not assumed from remote main.
- No deployment, live data changes or emails authorized for this feature. Final baseline must be refreshed before approval/release if concurrent PR234 advances.

## Fresh preservation update (2026-12-03 ~10:02 CST)
- Production frontend changed during implementation to READY dpl_3EtvSavaDwL38gu6YnnT72oVgfdU / taaruf-170p00kb5-bannaa.vercel.app, metadata source963557dc5c44a6f48d56f400f26bbf584cc1c177 (external-share release).
- PR234 remote advanced to777de1998c811c0b301440bd9b394ef36501fab4: documentation-only source difference versus88822423.
- Candidate explicitly merged both PR234 current head and live963557dc, preserving all release histories and source. Only merge conflicts were append-only progress entries (both retained) and schema-table audit inventory (union retained all tables). External profile share implementation is unchanged deployed dependency, not newly issued/shared data.
- Reverified merged composition:192files/2583tests and root TypeScript pass; fresh build/runtime follow. No other worktree, lock, release pipeline or deployment was changed by this task.
