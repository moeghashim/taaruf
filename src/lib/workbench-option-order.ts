import { isArchivedInterest, isResolvedInterest } from "./interest-lifecycle";
import { workbenchInterestCategory } from "./workbench-interest-category";
import { workbenchMatchActions } from "./workbench-match-actions";

type Interest = Parameters<typeof isResolvedInterest>[0] & Parameters<typeof workbenchInterestCategory>[0];
type Match = NonNullable<Parameters<typeof workbenchMatchActions>[0]>;

/** Presentation only: retain every row and its relative order within each group. */
function priorityFirst<T>(rows: readonly T[], priority: (row: T) => boolean): T[] {
  const first: T[] = [];
  const rest: T[] = [];
  for (const row of rows) (priority(row) ? first : rest).push(row);
  return [...first, ...rest];
}

export function orderWorkbenchMatches<T extends Match>(rows: readonly T[]): T[] {
  return priorityFirst(rows, row => workbenchMatchActions(row).length > 0);
}

export function orderWorkbenchInterests<T extends Interest>(rows: readonly T[]): T[] {
  return priorityFirst(rows, row => !isArchivedInterest(row) && !isResolvedInterest(row)
    && !["closed", "declined", "withdrawn", "contacts_released", "blocked_by_active_match"].includes(workbenchInterestCategory(row)));
}
