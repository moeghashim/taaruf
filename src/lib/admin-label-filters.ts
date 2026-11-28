/** Presentation only: never writes approval or background-check state. */
export function isPendingReview(reg: { _id: string; status: string }, labels: ReadonlySet<string>) {
  return reg.status === "pending" && !labels.has(reg._id);
}

export function matchesAdminLabelFilter(reg: { _id: string; status: string }, labels: ReadonlySet<string>, status: string, nonResponsiveOnly: boolean) {
  if (nonResponsiveOnly) return labels.has(reg._id) && (status === "all" || status === "waitlisted" || reg.status === status);
  return status !== "pending" || isPendingReview(reg, labels);
}
