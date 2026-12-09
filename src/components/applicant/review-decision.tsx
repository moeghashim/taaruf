import type { ApplicantApprovalNote, ConnectionNotice } from "../../../convex/contactGate";

const approvalCopy = {
  both_approved: "You’ve both given final approval. Our team will review the match before sharing contact details.",
  awaiting_sister: "Your final approval has been recorded. We’re waiting for the sister’s final approval. If she approves, our team will review the match before sharing contact details.",
  awaiting_brother: "Your final approval has been recorded. We’re waiting for the brother’s final approval. If he approves, our team will review the match before sharing contact details.",
};
const statusCopy: Record<ConnectionNotice, string> = {
  paused: "This connection is paused. No contact sharing is pending while it is paused.",
  closed: "This connection is closed. No further approval or contact sharing is pending.",
  unavailable: "This connection cannot move forward right now. Contact the team if you need help.",
  unconfirmed: "The current approval status could not be confirmed. Contact the team before taking another step.",
  released: "Contact details have already been shared for this connection. Check the contact details available to you.",
};
/** Only the canonical server projection authorizes a note; old payloads remain neutral. */
export function ReviewDecision({ decision, approvalNote, connectionNotice }: { decision?: string; approvalNote?: ApplicantApprovalNote; connectionNotice?: ConnectionNotice | null }) {
  if (decision === "closed") return <p className="notice">This connection is closed. No response is needed.</p>;
  if (decision !== "approved" && decision !== "declined" && decision !== "withdrawn") return connectionNotice ? <p className="notice">{statusCopy[connectionNotice]}</p> : null;
  return <div className="review-decision">
    <p className="review-decision-label">Your decision: <span className={"pill " + (decision === "approved" ? "green" : "rose")}>{decision}</span>.</p>
    {connectionNotice && <p className="notice">{statusCopy[connectionNotice]}</p>}
    {!connectionNotice && approvalNote && decision === "approved" && <p className="notice success">{approvalCopy[approvalNote]}</p>}
  </div>;
}
