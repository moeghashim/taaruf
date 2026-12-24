export const PRIVATE_DECISION_COPY = "Your answer is visible only to our admins, never to the other participant. It helps us suggest more suitable profiles in the future.";
export function needsPrivateDecisionNote(body: Record<string, unknown>) {
 if (body.action === "withdraw") return typeof body.matchId === "string";
 return body.decision === "decline" || body.approved === false || body.confirmed === false || ["pause", "pause_connection", "close_connection"].includes(String(body.action)) || (body.action === "followup" && body.status === "not_proceeding");
}
/** Reject invalid values without reflecting private text in errors or logs. */
export function decisionNoteInput(body: Record<string, unknown>) {
 if (body.decisionNote !== undefined && (typeof body.decisionNote !== "string" || body.decisionNote.length > 2000)) throw new Error("Invalid private note");
 if (typeof body.decisionNote !== "string" || !body.decisionNote.trim()) throw new Error("A private reason is required");
 if (body.decisionRequestId !== undefined && (typeof body.decisionRequestId !== "string" || !/^[a-zA-Z0-9_-]{16,100}$/.test(body.decisionRequestId))) throw new Error("Invalid decision request");
 return { decisionNote: body.decisionNote.trim(), ...(body.decisionRequestId !== undefined ? {decisionRequestId: body.decisionRequestId as string} : {}) };
}
