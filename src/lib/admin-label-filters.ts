import { isArchivedProfile } from "./profile-archive-filter";

/** Presentation only: never writes approval or background-check state. */
export function isPendingReview(reg: { _id: string; status: string; archivedAt?: number }, labels: ReadonlySet<string>) {
  return reg.status === "pending" && !isArchivedProfile(reg) && !labels.has(reg._id);
}

export function matchesAdminLabelFilter(reg: { _id: string; status: string; archivedAt?: number }, labels: ReadonlySet<string>, status: string, nonResponsiveOnly: boolean) {
  if (status === "pending" && isArchivedProfile(reg)) return false;
  if (nonResponsiveOnly) return labels.has(reg._id) && (status === "all" || status === "archived" || reg.status === status);
  return status !== "pending" || isPendingReview(reg, labels);
}
