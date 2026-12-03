/** Relative URLs only: no bearer storage capability is delivered to applicants. */
export function connectionPhotoUrl(scope: { interestId: string; matchId?: never } | { matchId: string; interestId?: never }, storageId: string, reviewTokenHash?: string): string {
  const params = new URLSearchParams(scope.interestId ? { interestId: scope.interestId, storageId } : { matchId: scope.matchId!, storageId });
  if (reviewTokenHash) params.set("reviewTokenHash", reviewTokenHash);
  return "/api/applicant/connection-photo?" + params.toString();
}
