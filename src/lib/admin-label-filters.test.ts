import { describe, expect, it } from "vitest";
import { isPendingReview, matchesAdminLabelFilter } from "./admin-label-filters";
import { matchesProfileListStatus } from "./profile-archive-filter";
import { profilePage } from "./profile-event-filter";
const labels = new Set<string>();
describe("archived pending exclusion", () => {
  it.each([undefined, 0, 123])("uses archive presence, not truthiness (%s)", archivedAt => {
    const r = { _id: "a", status: "pending", archivedAt };
    expect(isPendingReview(r, labels)).toBe(archivedAt === undefined);
    expect(matchesAdminLabelFilter(r, labels, "pending", false)).toBe(archivedAt === undefined);
    expect(matchesAdminLabelFilter(r, new Set(["a"]), "pending", true)).toBe(archivedAt === undefined);
  });
  it("preserves nonresponsive exclusions and historical archive visibility", () => {
    const r = { _id: "a", status: "pending", archivedAt: 1 };
    expect(isPendingReview({ ...r, archivedAt: undefined }, new Set(["a"]))).toBe(false);
    for (const status of ["all", "archived"] as const) {
      expect(matchesAdminLabelFilter(r, labels, status, false)).toBe(true);
      expect(matchesProfileListStatus(r, status)).toBe(true);
    }
    for (const status of ["approved", "rejected"]) expect(isPendingReview({ _id: "a", status }, labels)).toBe(false);
  });
  it("keeps count and pagination aligned through archive and restoration", () => {
    const rows = Array.from({ length: 51 }, (_, i) => ({ _id: String(i), status: "pending", archivedAt: i < 26 ? 123 : undefined }));
    const visible = () => rows.filter(r => matchesAdminLabelFilter(r, labels, "pending", false) && matchesProfileListStatus(r, "pending"));
    expect(visible().length).toBe(rows.filter(r => isPendingReview(r, labels)).length);
    expect(profilePage(visible(), 3)).toMatchObject({ page: 1, pages: 1 });
    rows[26].archivedAt = 456;
    expect(visible()).toHaveLength(24);
    rows[26].archivedAt = undefined;
    expect(visible()).toHaveLength(25);
    expect(rows).toHaveLength(51);
  });
});
