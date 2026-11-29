import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const secret = "synthetic-admin-only";
afterEach(() => vi.unstubAllEnvs());
const fixture = { name: "Synthetic", age: 28, gender: "male" as const, maritalStatus: "single", education: "bachelor", job: "Engineer", email: "synthetic@example.invalid", phone: "555-0100", status: "pending" as const, backgroundCheck: "pending", createdAt: 1, publicApplicantNumber: 42, adminNotes: "Preserve history", searchStatus: "active" as const, paymentStatus: "paid" as const };

test("label apply/remove is idempotent and preserves every profile field and lifecycle", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  const t = convexTest(schema, modules);
  const id = await t.run(ctx => ctx.db.insert("registrations", fixture));
  const before = await t.query(api.registrations.getById, { id, adminSecret: secret });
  for (const nonResponsive of [true, true, false, false]) {
    await t.mutation(api.registrations.setNonResponsiveLabel, { adminSecret: secret, id, nonResponsive });
    expect(await t.query(api.registrations.getNonResponsiveLabels, { adminSecret: secret })).toEqual(nonResponsive ? [id] : []);
    expect(await t.query(api.registrations.getById, { id, adminSecret: secret })).toEqual(before);
    expect(await t.query(api.registrations.getAll, { adminSecret: secret })).toEqual([{ ...before, images: [], imageUrls: [] }]);
    expect(await t.run(ctx => ctx.db.system.query("_scheduled_functions").collect())).toEqual([]);
  }
});

test("unauthorized/applicant callers and missing server configuration fail closed", async () => {
  const t = convexTest(schema, modules);
  const id = await t.run(ctx => ctx.db.insert("registrations", fixture));
  for (const configured of [secret, ""]) {
    vi.stubEnv("ATTENDANCE_ADMIN_SECRET", configured);
    for (const caller of [t, t.withIdentity({ subject: "applicant", issuer: "synthetic" })]) {
      await expect(caller.query(api.registrations.getNonResponsiveLabels, { adminSecret: "" })).rejects.toThrow("Unauthorized");
      await expect(caller.mutation(api.registrations.setNonResponsiveLabel, { adminSecret: "wrong", id, nonResponsive: true })).rejects.toThrow("Unauthorized");
    }
  }
  expect(await t.run(ctx => ctx.db.query("adminApplicantLabels").collect())).toEqual([]);
});

test("complete label set includes applicants beyond a typical 50-row page", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const ids = [];
    for (let i = 0; i < 125; i++) ids.push(await ctx.db.insert("registrations", { ...fixture, email: i + "@example.invalid", publicApplicantNumber: i + 1 }));
    return ids;
  });
  for (const id of [ids[0], ids[70], ids[124]]) await t.mutation(api.registrations.setNonResponsiveLabel, { adminSecret: secret, id, nonResponsive: true });
  expect(await t.query(api.registrations.getNonResponsiveLabels, { adminSecret: secret })).toEqual([ids[0], ids[70], ids[124]]);
  expect((await t.query(api.registrations.getAll, { adminSecret: secret }))).toHaveLength(125);
});

test("missing applicant rejected without orphan label", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  const t = convexTest(schema, modules);
  const id = await t.run(async ctx => { const id = await ctx.db.insert("registrations", fixture); await ctx.db.delete(id); return id; });
  await expect(t.mutation(api.registrations.setNonResponsiveLabel, { adminSecret: secret, id, nonResponsive: true })).rejects.toThrow("Applicant not found");
});

 test("pending queue hides/restores labels before slicing; other statuses unchanged", async () => {
  const { isPendingReview, matchesAdminLabelFilter } = await import("../src/lib/admin-label-filters");
  const rows = Array.from({ length: 125 }, (_, i) => ({ _id: String(i), status: i === 124 ? "approved" : "pending" }));
  const labels = new Set(["0", "70", "124"]);
  expect(rows.filter(r => isPendingReview(r, labels))).toHaveLength(122);
  expect(rows.filter(r => isPendingReview(r, labels)).slice(0, 5).map(r => r._id)).toEqual(["1", "2", "3", "4", "5"]);
  expect(rows.filter(r => matchesAdminLabelFilter(r, labels, "pending", true)).map(r => r._id)).toEqual(["0", "70"]);
  expect(matchesAdminLabelFilter(rows[124], labels, "approved", false)).toBe(true);
  labels.delete("0"); labels.delete("124");
  expect(rows.filter(r => isPendingReview(r, labels))).toHaveLength(123);
  expect(isPendingReview(rows[124], labels)).toBe(false);
 });
