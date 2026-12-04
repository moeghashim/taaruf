/** Hard-coded release stop. Not configurable through environment or API.
 * Remove only after all sender reservations are implemented and reviewed. */
export function permanentDeletionReleaseBlockers(): string[] {
 return ["Release blocked: legacy email send fencing is incomplete"];
}
