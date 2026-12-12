import type { ConvexHttpClient } from "convex/browser";
import type { Id } from "../../convex/_generated/dataModel";
import { api } from "../../convex/_generated/api";
import { createToken, hashToken } from "./applicant-session";
import { sendConfirmationEmail, sendEventRegistrationReceivedEmail } from "./email";

export async function sendEventReceipt(convex: ConvexHttpClient, eventRegistrationId: Id<"eventRegistrations">, receiptAttempt?: number) {
  const adminSecret = process.env.ATTENDANCE_ADMIN_SECRET;
  if (!adminSecret) throw new Error("Receipt server authorization not configured");
  const token = crypto.randomUUID();
  const claim = await convex.mutation(api.events.claimRegistrationReceivedEmailV2, { eventRegistrationId, adminSecret, token, receiptAttempt });
  if (!claim.claimed) return { sent: false, ...(claim.error ? { error: claim.error } : {}) };
  if (!claim.key) throw new Error("Incomplete event receipt claim");
  let payload;
  try {
    payload = await convex.mutation(api.events.validateRegistrationReceivedEmailV2, { eventRegistrationId, adminSecret, token, key: claim.key });
    if (!payload?.name || !payload.email || typeof payload.referenceOnly !== "boolean"
      || !payload.eventReference || (payload.registrationStatus !== "pending" && payload.registrationStatus !== "waitlisted")
      || (!payload.referenceOnly && !payload.eventTitle)) throw new Error("Incomplete validated event receipt payload");
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause);
    await convex.mutation(api.events.recordRegistrationReceivedEmailFailureV2, { eventRegistrationId, adminSecret, token, key: claim.key, error });
    return { sent: false, error };
  }
  // The claim may contain historical sensitive snapshots; never send from it.
  const result = await sendEventRegistrationReceivedEmail({
    name: payload.name, email: payload.email,
    eventTitle: payload.referenceOnly ? undefined : payload.eventTitle,
    referenceOnly: payload.referenceOnly, eventReference: payload.eventReference,
    registrationStatus: payload.registrationStatus, eventRegistrationId,
    idempotencyKey: payload.referenceOnly ? `${claim.key}/reference-only` : claim.key,
  }).catch((cause: unknown) => ({ success: false, error: cause instanceof Error ? cause.message : String(cause) }));
  await convex.mutation(api.events.recordRegistrationReceivedEmailFailureV2, {
    eventRegistrationId, adminSecret, token, key: claim.key,
    error: result.success ? undefined : result.error || "Receipt delivery failed",
    // The email adapter does not distinguish transport ambiguity from rejection.
    // Conservatively reconcile every provider failure; validation failures above are known unsent.
    uncertain: !result.success,
  });
  return { sent: result.success, error: result.error };
}

/** Immutable checkout association, never profile's latest event or unverified metadata. */
export async function sendCheckoutEventReceipt(convex: ConvexHttpClient, stripeSessionId: string) {
  const link = await convex.query(api.registrations.resolveCheckoutReceipt, { stripeSessionId, adminSecret: process.env.ATTENDANCE_ADMIN_SECRET || "" });
  if (!link) return { sent: false, error: "Historical checkout has no safe receipt association; manual reconciliation required" };
  if (!link.eventRegistrationId) return { sent: false, nonEvent: true, registrationId: link.registrationId };
  return await sendEventReceipt(convex, link.eventRegistrationId, link.receiptAttempt ?? 0);
}

export async function sendCheckoutReceipt(convex: ConvexHttpClient, stripeSessionId: string, appUrl: string) {
  const receipt = await sendCheckoutEventReceipt(convex, stripeSessionId);
  if (!("nonEvent" in receipt)) return receipt;
  const adminSecret = process.env.ATTENDANCE_ADMIN_SECRET || "";
  const token = crypto.randomUUID();
  const loginToken = createToken();
  const claim = await convex.mutation(api.registrations.claimWelcomeReceipt, { stripeSessionId, adminSecret, token, tokenHash: hashToken(loginToken), profileUrl: appUrl + "/api/applicant/login/verify?token=" + encodeURIComponent(loginToken) });
  if (!claim.claimed) return { sent: false, error: claim.error };
  if (!claim.name || !claim.email || !claim.profileUrl || !claim.key) throw new Error("Incomplete welcome claim");
  const result = await sendConfirmationEmail({ name: claim.name, email: claim.email, profileUrl: claim.profileUrl, idempotencyKey: claim.key });
  await convex.mutation(api.registrations.finishWelcomeReceipt, { stripeSessionId, adminSecret, token, error: result.success ? undefined : result.error || "Welcome delivery failed" });
  return { sent: result.success, error: result.error };
}
