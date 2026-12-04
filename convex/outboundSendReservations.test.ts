import { convexTest } from "convex-test";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { hasOutboundSendReservation } from "./outboundSendReservations";
const adminSecret = "synthetic-reservation-admin";
beforeEach(() => vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
async function setup() {
  const t = convexTest(schema, modules);
  const id = await t.run(ctx => ctx.db.insert("registrations", { name: "Synthetic", email: "send@example.invalid", phone: "555", age: 30, gender: "male", maritalStatus: "single", education: "bachelor", job: "private", status: "pending", createdAt: 1, profileAccessToken: "profile", profileAccessTokenIssuedAt: Date.now() }));
  await t.mutation(api.applicantAuth.createLoginToken, { adminSecret, email: "send@example.invalid", tokenHash: "login" });
  const args = { adminSecret, registrationId: id, expectedEmail: "send@example.invalid", capability: { kind: "login" as const, tokenHash: "login" } };
  return { t, id, args };
}
test("both sender families persist non-PII fences; unresolved and accepted never expire", async () => {
  const { t, id, args } = await setup();
  const reservationId = await t.mutation(api.outboundSendReservations.reserve, args);
  await t.mutation(api.outboundSendReservations.reserve, { ...args, capability: { kind: "profile_link", token: "profile" } });
  vi.useFakeTimers(); vi.setSystemTime(Date.now() + 365 * 86400000);
  expect(await t.run(ctx => hasOutboundSendReservation(ctx, id))).toBe(true);
  await t.mutation(api.outboundSendReservations.recordAccepted, { adminSecret, reservationId });
  await t.mutation(api.outboundSendReservations.recordAccepted, { adminSecret, reservationId });
  const rows = await t.run(ctx => ctx.db.query("outboundSendReservations").collect());
  expect(rows.map(row => row.state)).toEqual(["accepted", "unresolved"]);
  expect(JSON.stringify(rows)).not.toMatch(/send@example|tokenHash|profileAccessToken|expiresAt|leaseUntil/);
  expect(await t.run(ctx => hasOutboundSendReservation(ctx, id))).toBe(true);
});
for (const scenario of ["auth", "email", "retired", "missing", "deleted", "token", "consumed", "expired", "cutoff", "profile-token"] as const) {
  test("reservation refuses " + scenario + " without inserting a fence", async () => {
    const { t, id, args } = await setup();
    if (scenario === "auth") args.adminSecret = "wrong";
    if (scenario === "email") args.expectedEmail = "changed@example.invalid";
    if (scenario === "token") args.capability.tokenHash = "wrong";
    if (scenario === "retired") await t.run(ctx => ctx.db.patch(id, { securityRetiredAt: 1 }));
    if (scenario === "missing") await t.run(ctx => ctx.db.delete(id));
    if (scenario === "deleted") await t.run(ctx => ctx.db.insert("deletedApplicants", { registrationId: id, feeStatus: "unknown", fingerprint: "synthetic", confirmation: "DELETE" }));
    if (scenario === "consumed" || scenario === "expired") await t.run(async ctx => {
      const row = await ctx.db.query("applicantLoginTokens").first();
      await ctx.db.patch(row!._id, scenario === "consumed" ? { consumedAt: 1 } : { expiresAt: 1 });
    });
    if (scenario === "cutoff") await t.run(ctx => ctx.db.insert("settings", { key: "capabilitySecurityCutoffMs", value: String(Date.now() + 1000) }));
    await expect(t.mutation(api.outboundSendReservations.reserve, scenario === "profile-token" ? { ...args, capability: { kind: "profile_link", token: "wrong" } } : args)).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.query("outboundSendReservations").collect())).toEqual([]);
  });
}
test("acceptance bookkeeping requires authentication and never deletes the fence", async () => {
  const { t, args } = await setup();
  const reservationId = await t.mutation(api.outboundSendReservations.reserve, args);
  await expect(t.mutation(api.outboundSendReservations.recordAccepted, { adminSecret: "wrong", reservationId })).rejects.toThrow("Unauthorized");
  expect(await t.run(ctx => ctx.db.get(reservationId))).toMatchObject({ state: "unresolved" });
});
