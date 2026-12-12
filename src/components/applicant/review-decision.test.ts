import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewDecision } from "./review-decision";
const notes = [undefined, null, "both_approved", "awaiting_sister", "awaiting_brother"] as const;
for (const decision of [undefined, "pending", "accepted", "approved", "declined", "withdrawn"]) for (const approvalNote of notes) test(String(decision) + " " + approvalNote, () => {
  const html = renderToStaticMarkup(ReviewDecision({ decision, approvalNote }));
  expect(html.includes("notice success")).toBe(decision === "approved" && !!approvalNote);
  expect(html).not.toContain("after the admin");
  if (decision === "approved" && approvalNote === "both_approved") expect(html).toContain("You’ve both given final approval. Our team will review the match before sharing contact details.");
  if (decision === "approved" && approvalNote?.startsWith("awaiting_")) {
    const sister = approvalNote === "awaiting_sister";
    expect(html).toContain("Your final approval has been recorded. We’re waiting for the " + (sister ? "sister’s" : "brother’s") + " final approval. If " + (sister ? "she" : "he") + " approves, our team will review the match before sharing contact details.");
  }
});

for(const connectionNotice of ['paused','closed','unavailable','unconfirmed','released'] as const) test('exception overrides a stale approval note '+connectionNotice,()=>{
 const html=renderToStaticMarkup(ReviewDecision({decision:'approved',approvalNote:'both_approved',connectionNotice}));
 expect(html).not.toContain('You’ve both given final approval');expect(html).not.toContain('Our team will review');expect(html).toContain('notice');
});
