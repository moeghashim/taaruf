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
  for (const pendingMoreInformation of [true, true, false, false]) {
    await t.mutation(api.registrations.setPendingInformationLabel, { adminSecret: secret, id, pendingMoreInformation });
    expect(await t.query(api.registrations.getPendingInformationLabels, { adminSecret: secret })).toEqual(pendingMoreInformation ? [id] : []);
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
      await expect(caller.query(api.registrations.getPendingInformationLabels, { adminSecret: "" })).rejects.toThrow("Unauthorized");
      await expect(caller.mutation(api.registrations.setPendingInformationLabel, { adminSecret: "wrong", id, pendingMoreInformation: true })).rejects.toThrow("Unauthorized");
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
  for (const id of [ids[0], ids[70], ids[124]]) await t.mutation(api.registrations.setPendingInformationLabel, { adminSecret: secret, id, pendingMoreInformation: true });
  expect(await t.query(api.registrations.getPendingInformationLabels, { adminSecret: secret })).toEqual([ids[0], ids[70], ids[124]]);
  expect((await t.query(api.registrations.getAll, { adminSecret: secret }))).toHaveLength(125);
});

test("missing applicant rejected without orphan label", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  const t = convexTest(schema, modules);
  const id = await t.run(async ctx => { const id = await ctx.db.insert("registrations", fixture); await ctx.db.delete(id); return id; });
  await expect(t.mutation(api.registrations.setPendingInformationLabel, { adminSecret: secret, id, pendingMoreInformation: true })).rejects.toThrow("Applicant not found");
});


test("independent labels coexist; clearing either preserves the other", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  const t = convexTest(schema, modules);
  const id = await t.run(ctx => ctx.db.insert("registrations", fixture));
  await t.mutation(api.registrations.setPendingInformationLabel, {adminSecret:secret,id,pendingMoreInformation:true});
  await t.mutation(api.registrations.setNonResponsiveLabel, {adminSecret:secret,id,nonResponsive:true});
  await t.mutation(api.registrations.setNonResponsiveLabel, {adminSecret:secret,id,nonResponsive:false});
  expect(await t.query(api.registrations.getPendingInformationLabels,{adminSecret:secret})).toEqual([id]);
  await t.mutation(api.registrations.setNonResponsiveLabel, {adminSecret:secret,id,nonResponsive:true});
  await t.mutation(api.registrations.setPendingInformationLabel, {adminSecret:secret,id,pendingMoreInformation:false});
  expect(await t.query(api.registrations.getNonResponsiveLabels,{adminSecret:secret})).toEqual([id]);
});

test("nonpending and archived cannot be flagged; existing flags can be cleared after review", async () => {
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret);
  const t = convexTest(schema, modules);
  const id = await t.run(ctx => ctx.db.insert("registrations", fixture));
  await t.mutation(api.registrations.setPendingInformationLabel,{adminSecret:secret,id,pendingMoreInformation:true});
  for (const patch of [{status:"approved" as const}, {status:"rejected" as const}, {status:"pending" as const,archivedAt:0}]) {
    await t.run(ctx => ctx.db.patch(id,patch));
    await expect(t.mutation(api.registrations.setPendingInformationLabel,{adminSecret:secret,id,pendingMoreInformation:true})).rejects.toThrow("Only active pending");
    await t.mutation(api.registrations.setPendingInformationLabel,{adminSecret:secret,id,pendingMoreInformation:false});
    expect(await t.query(api.registrations.getPendingInformationLabels,{adminSecret:secret})).toEqual([]);
  }
});
