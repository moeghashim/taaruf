import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { sessionAllowed } from "./capabilitySecurity";
import { isSecurityRetired } from "./registrationSecurity";

/** Audience only: existing profile/payment/confirmation checks remain independent. */
export function canAccessEvent(event: Doc<"events"> | null, applicant?: Doc<"registrations"> | null): boolean {
  if (!event) return false;
  if (event.visibility !== "selected") return true;
  return !!applicant && applicant.archivedAt === undefined && !isSecurityRetired(applicant) && (event.selectedApplicantIds ?? []).includes(applicant._id);
}
export function requireEventAccess(event: Doc<"events"> | null, applicant?: Doc<"registrations"> | null) {
  if (!canAccessEvent(event, applicant)) throw new Error("Event not found");
}
export async function eventSessionApplicant(ctx: QueryCtx, sessionHash?: string) {
  if (!sessionHash) return null;
  const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", sessionHash)).unique();
  if (!session || !await sessionAllowed(ctx, session)) return null;
  return await ctx.db.get(session.registrationId);
}
export function applicantEventDto(event: Doc<"events">) {
  const { selectedApplicantIds, adminNotes, legacyNamedSendExposed, ...safe } = event;
  void selectedApplicantIds; void adminNotes; void legacyNamedSendExposed;
  return { ...safe, visibility: event.visibility ?? "default" };
}
export async function validateAudience(ctx: QueryCtx, ids?: Id<"registrations">[]) {
  if (!ids) return;
  if (ids.length > 1000 || new Set(ids).size !== ids.length) throw new Error("Select at most 1000 unique applicants");
  for (const id of ids) {
    const row = await ctx.db.get(id);
    if (!row || isSecurityRetired(row)) throw new Error("Selected applicant not found or retired");
  }
}
/** Independent permanent event counter. Never derives a reference from a code/token. */
export async function nextEventNumber(ctx: MutationCtx) {
  const key = "publicEventNumberHighWaterMark";
  const counter = await ctx.db.query("settings").withIndex("by_key", q => q.eq("key", key)).unique();
  let high = Number(counter?.value ?? "0");
  if (!Number.isSafeInteger(high) || high < 0) throw new Error("Invalid event number counter");
  for await (const event of ctx.db.query("events")) high = Math.max(high, event.publicEventNumber ?? 0);
  const value = String(high + 1);
  if (counter) await ctx.db.patch(counter._id, { value });
  else await ctx.db.insert("settings", { key, value });
  return high + 1;
}
export async function ensureEventNumber(ctx: MutationCtx, event: Doc<"events">) {
  if (event.publicEventNumber !== undefined) return event.publicEventNumber;
  const number = await nextEventNumber(ctx);
  await ctx.db.patch(event._id, { publicEventNumber: number });
  return number;
}
export function eventReference(event: Doc<"events"> | null) {
  return event?.publicEventNumber === undefined ? null : `Event #${event.publicEventNumber}`;
}

/** Indexed range read conflicts with concurrent final-validation inserts in Convex OCC. */
export async function requireAudienceSendExclusion(ctx: MutationCtx, event: Doc<"events">,
  visibility: "default" | "selected", selectedApplicantIds: Id<"registrations">[]) {
  if (visibility !== "selected") return;
  if (event.visibility !== "selected") {
    const deny = () => { throw new Error("This event has legacy public email exposure and must remain public. Create a new selected event instead."); };
    if (event.legacyNamedSendExposed) deny();
    for await (const email of ctx.db.query("eventRegistrationEmails").withIndex("by_eventId_and_kind", q => q.eq("eventId", event._id))) {
      if (email.protocol !== "v2") deny();
    }
    // Include superseded enrollments and EVERY historical attempt, including sent rows.
    // ASCII '/' < every suffix character < '0' at the final delimiter position.
    // The exclusive upper bound is the next ASCII delimiter, not an attempt cap.
    for await (const row of ctx.db.query("eventRegistrations").withIndex("by_eventId", q => q.eq("eventId", event._id))) {
      const prefix = `event-registration-received/${row._id}/`;
      const upper = `event-registration-received/${row._id}0`;
      for await (const delivery of ctx.db.query("receiptDeliveries").withIndex("by_key", q => q.gte("key", prefix).lt("key", upper))) {
        if (delivery.protocol !== "v2") deny();
      }
    }
  }
  for await (const send of ctx.db.query("eventSensitiveSends").withIndex("by_eventId", q => q.eq("eventId", event._id))) {
    if (!selectedApplicantIds.includes(send.registrationId)) throw new Error("Audience change conflicts with unresolved sensitive email; retry after completion or explicit provider reconciliation");
  }
}

/** Same event read/write as conversion: OCC serializes exposure against privacy changes. */
export async function exposeLegacyNamedSend(ctx: MutationCtx, eventId: Id<"events">) {
  const event = await requireLegacyPublicEvent(ctx, eventId);
  if (!event.legacyNamedSendExposed) await ctx.db.patch(eventId, { legacyNamedSendExposed: true });
}
export async function armSensitiveSend(ctx: MutationCtx, eventId: Id<"events">, registrationId: Id<"registrations">, key: string, token: string) {
  const prior = await ctx.db.query("eventSensitiveSends").withIndex("by_key", q => q.eq("key", key)).unique();
  if (prior) throw new Error("Sensitive email unresolved; explicit provider reconciliation required");
  await ctx.db.insert("eventSensitiveSends", { eventId, registrationId, key, token, armedAt: Date.now(), state: "sending" });
}
export async function settleSensitiveSend(ctx: MutationCtx, key: string, token: string, uncertain: boolean) {
  const guard = await ctx.db.query("eventSensitiveSends").withIndex("by_key", q => q.eq("key", key)).unique();
  if (!guard || guard.token !== token) return;
  if (uncertain) await ctx.db.patch(guard._id, { state: "uncertain" });
  else await ctx.db.delete(guard._id);
}

export async function requireLegacyPublicEvent(ctx: QueryCtx, eventId: Id<"events">) {
  const event = await ctx.db.get(eventId);
  if (!event || event.visibility === "selected") throw new Error("Legacy sender supports public events only");
  return event;
}
