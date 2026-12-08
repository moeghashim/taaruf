import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

type ApprovalTimes = Pick<Doc<"interestFlows">, "requesterFinalApprovalAt" | "recipientFinalApprovalAt" | "requesterExplicitFinalAt" | "recipientExplicitFinalAt"> & {sisterConfirmedAt?: number};
export async function preserveFinalApprovalHistory(ctx: MutationCtx, interest: Doc<"interests">, flow: Doc<"interestFlows">, next: Partial<ApprovalTimes>, reason: "explicit_confirmation" | "final_decline" | "bilateral_join" | "held_connection_reopened", actorRegistrationId?: Id<"registrations">) {
  const previous: ApprovalTimes = {requesterFinalApprovalAt: flow.requesterFinalApprovalAt, recipientFinalApprovalAt: flow.recipientFinalApprovalAt, requesterExplicitFinalAt: flow.requesterExplicitFinalAt, recipientExplicitFinalAt: flow.recipientExplicitFinalAt, sisterConfirmedAt: interest.femaleWorkflow?.sisterConfirmedAt};
  if (!(Object.keys(next) as (keyof ApprovalTimes)[]).some(key => previous[key] !== undefined && previous[key] !== next[key])) return;
  await ctx.db.insert("interestFlowEvents", {interestId: interest._id, interestFlowId: flow._id, actor: actorRegistrationId ? "applicant" : "system", ...(actorRegistrationId ? {actorRegistrationId} : {}), eventType: "final_approval_metadata_preserved", message: JSON.stringify({reason, previous}), createdAt: Date.now()});
}
