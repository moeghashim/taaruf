/** An in-memory receipt; never persisted in browser storage. */
export type WithdrawalNotice = { applicantNumber: number; eventId: string | null; text: string };
type Snapshot = {
  applicant: { applicantNumber: number | null };
  interestSubmissionEventId: string | null;
  interestSubmissions: { interestId: string }[];
  eventWithdrawalLimit?: number;
  eventWithdrawalCount?: number | null;
  eventWithdrawalsRemaining?: number | null;
};
export function withdrawalNotice(before: Snapshot, after: Snapshot, interestId: string): WithdrawalNotice | null {
  const applicantNumber = before.applicant.applicantNumber;
  if (applicantNumber == null || applicantNumber !== after.applicant.applicantNumber
    || before.interestSubmissionEventId !== after.interestSubmissionEventId) return null;
  // Current-event submission membership proves the event and charged slot;
  // the existing row DTO exposes neither. Never infer these from a row count.
  const chargedHere = before.interestSubmissionEventId !== null
    && before.interestSubmissions.some(row => row.interestId === interestId);
  const returned = chargedHere && !after.interestSubmissions.some(row => row.interestId === interestId);
  let text = "Interest withdrawn. Any interest slot charged for this interest has been returned.";
  if (returned) text = "Interest withdrawn. Your interest slot has been returned.";
  const { eventWithdrawalLimit: limit, eventWithdrawalCount: count, eventWithdrawalsRemaining: remaining } = after;
  if (chargedHere && Number.isInteger(limit) && Number.isInteger(count) && Number.isInteger(remaining)
    && limit! > 0 && count! >= 0 && remaining! >= 0 && count! + remaining! === limit) {
    text += " Withdrawals for your current event: " + count + " of " + limit + " used · " + remaining + " remaining.";
    if (remaining === 0) text += " You’ve reached the withdrawal limit for this event. You can still use any available interest slots.";
  }
  return { applicantNumber, eventId: after.interestSubmissionEventId, text };
}
