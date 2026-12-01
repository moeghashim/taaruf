import type { Doc } from "../../convex/_generated/dataModel";
/** Presentation policy only. Existing transactional mutations remain authoritative. */
export function workbenchMatchActions(match: (Doc<"matches"> & { legacyContactsReleased?: boolean }) | null): ("declined" | "paused" | "closed")[] {
 if (!match || match.testResetAt !== undefined || ["closed", "declined"].includes(match.status)) return [];
 const released = (!match.contactGate && match.legacyContactsReleased === true) || match.contactGate === "contacts_released" || match.status === "contact_shared" || match.adminReleasedAt !== undefined || match.contactSharedNotificationSentAt !== undefined;
 if (released) return match.status === "paused" ? ["closed"] : ["paused", "closed"];
 // Legacy pre-release pauses retain Resume, never pretend contacts were disclosed.
 return ["declined"];
}
