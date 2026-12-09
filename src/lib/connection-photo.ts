import { hash } from "fast-sha256";

type PhotoScope = { interestId: string; matchId?: never; shareToken?: never } | { matchId: string; interestId?: never; shareToken?: never } | { shareToken: string; interestId?: never; matchId?: never };
export function connectionPhotoSelector(scope: PhotoScope, storageId: string): string {
  const key = scope.interestId ? ["interest", scope.interestId] : scope.matchId ? ["match", scope.matchId] : ["share", scope.shareToken];
  return Array.from(hash(new TextEncoder().encode(JSON.stringify([...key, storageId]))), byte => byte.toString(16).padStart(2, "0")).join("");
}
export function connectionPhotoUrl(scope: PhotoScope, storageId: string, reviewTokenHash?: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(scope)) if (value) params.set(key, value);
  params.set("photo", connectionPhotoSelector(scope, storageId));
  if (reviewTokenHash) params.set("reviewTokenHash", reviewTokenHash);
  return "/api/applicant/connection-photo?" + params.toString();
}
