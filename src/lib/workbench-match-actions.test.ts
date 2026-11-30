import { expect, test } from "vitest";
import type { Doc } from "../../convex/_generated/dataModel";
import { workbenchMatchActions } from "./workbench-match-actions";
const match = (values: Partial<Doc<"matches">>) => values as Doc<"matches">;
test("pre-release offers admin decline, never pause or close", () => {
 for (const status of ["new", "reviewing", "paused"] as const) expect(workbenchMatchActions(match({ status, contactGate: "pending_admin_approval" }))).toEqual(["declined"]);
});
test("disclosure preserves pause/close vocabulary even on legacy records", () => {
 expect(workbenchMatchActions(match({ status: "contact_shared" }))).toEqual(["paused", "closed"]);
 expect(workbenchMatchActions(match({ status: "reviewing", adminReleasedAt: 1 }))).toEqual(["paused", "closed"]);
 expect(workbenchMatchActions(match({ status: "paused", contactGate: "contacts_released" }))).toEqual(["closed"]);
});
test("missing, reset and terminal matches have no lifecycle action", () => {
 expect(workbenchMatchActions(null)).toEqual([]);
 for (const status of ["closed", "declined"] as const) expect(workbenchMatchActions(match({ status, contactGate: "contacts_released" }))).toEqual([]);
 expect(workbenchMatchActions(match({ status: "reviewing", testResetAt: 1 }))).toEqual([]);
});

test("linked-flow disclosure is legacy evidence only when no explicit gate exists", () => {
 const legacy = { ...match({ status: "paused" }), legacyContactsReleased: true };
 expect(workbenchMatchActions(legacy)).toEqual(["closed"]);
 expect(workbenchMatchActions({ ...legacy, contactGate: "pending_admin_approval" })).toEqual(["declined"]);
});
