import { expect, test } from "vitest";
import type { Doc } from "../../convex/_generated/dataModel";
import { orderWorkbenchInterests, orderWorkbenchMatches } from "./workbench-option-order";
const ids = (rows: { _id: string }[]) => rows.map(row => row._id);
const match = (_id: string, status: Doc<"matches">["status"]) => ({ _id, status } as Doc<"matches">);
test("open matches precede terminal history without sorting either group or mutating input", () => {
  const rows = [match("closed", "closed"), match("new", "new"), match("declined", "declined"), match("paused", "paused"), match("released", "contact_shared"), match("reviewing", "reviewing")];
  expect(ids(orderWorkbenchMatches(rows))).toEqual(["new", "paused", "released", "reviewing", "closed", "declined"]);
  expect(ids(rows)).toEqual(["closed", "new", "declined", "paused", "released", "reviewing"]);
});
test("canonical conflicts, completed flows, linked conversion and revoked consent stay selectable after unfinished interests", () => {
  const rows = [
    { _id: "closed", status: "closed" },
    { _id: "blocked", status: "active", workbenchReview: { label: "Blocked", blockedByActiveMatch: true } },
    { _id: "waiting", status: "active" },
    { _id: "converted", status: "converted_to_match", matchId: "linked", match: match("linked", "reviewing") },
    { _id: "review", status: "converted_to_match", matchId: "missing" },
    { _id: "released", status: "active", workbenchReview: { label: "Contacts released", progressCategory: "contacts_released" } },
    { _id: "canonicalClosed", status: "active", workbenchReview: { label: "Closed", progressCategory: "closed" } },
    { _id: "new", status: "new" },
    { _id: "revoked", status: "active", femaleWorkflow: { state: "revoked" } },
    { _id: "deferred", status: "deferred" },
  ] as (Parameters<typeof orderWorkbenchInterests>[0][number] & { _id: string })[];
  const before = [...rows];
  expect(ids(orderWorkbenchInterests(rows))).toEqual(["waiting", "review", "new", "deferred", "closed", "blocked", "converted", "released", "canonicalClosed", "revoked"]);
  expect(rows).toEqual(before);
  expect(new Set(orderWorkbenchInterests(rows))).toEqual(new Set(rows));
});
test("empty inputs remain empty", () => {
  expect(orderWorkbenchMatches([])).toEqual([]);
  expect(orderWorkbenchInterests([])).toEqual([]);
});
