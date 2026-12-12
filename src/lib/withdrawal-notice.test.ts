import { describe, expect, it } from "vitest";
import { withdrawalNotice } from "./withdrawal-notice";
const before = { applicant: { applicantNumber: 7579 }, interestSubmissionEventId: "event", interestSubmissions: [{ interestId: "one" }], eventWithdrawalLimit: 3, eventWithdrawalCount: 0, eventWithdrawalsRemaining: 3 };
const after = { ...before, interestSubmissions: [], eventWithdrawalCount: 1, eventWithdrawalsRemaining: 2 };
describe("post-withdrawal receipt contract", () => {
 it("uses the refreshed budget, not local increment arithmetic", () => {
  expect(withdrawalNotice(before, { ...after, eventWithdrawalCount: 3, eventWithdrawalsRemaining: 0 }, "one")?.text).toContain("3 of 3 used · 0 remaining");
 });
 it("cannot cross applicant or event boundaries", () => {
  expect(withdrawalNotice(before, { ...after, applicant: { applicantNumber: 99 } }, "one")).toBeNull();
  expect(withdrawalNotice(before, { ...after, interestSubmissionEventId: "other" }, "one")).toBeNull();
  expect(withdrawalNotice({ ...before, applicant: { applicantNumber: null } }, after, "one")).toBeNull();
 });
 it("does not invent a count for old-event, uncharged, or unmetered interests", () => {
  expect(withdrawalNotice(before, after, "old-event-interest")?.text).toBe("Interest withdrawn. Any interest slot charged for this interest has been returned.");
  expect(withdrawalNotice(before, { ...after, eventWithdrawalCount: null, eventWithdrawalsRemaining: null }, "one")?.text).not.toContain("used");
 });
 it("rejects inconsistent budget data", () => {
  expect(withdrawalNotice(before, { ...after, eventWithdrawalCount: 2 }, "one")?.text).not.toContain("used");
 });
});
