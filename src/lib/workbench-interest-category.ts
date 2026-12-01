export type WorkbenchReview = { label: string; stageLabel?: string; blockedByActiveMatch?: boolean };
/** Presentation category only. Never feed this value to a status mutation. */
export function workbenchInterestCategory(interest: { status: string; workbenchReview?: WorkbenchReview | null }) {
  return !["closed", "declined", "withdrawn"].includes(interest.status) && interest.workbenchReview?.blockedByActiveMatch === true ? "blocked_by_active_match" : interest.status;
}
export const BLOCKED_INTEREST_LABEL = "Blocked by active match";
