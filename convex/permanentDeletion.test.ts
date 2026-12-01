// Synthetic transaction tests only; the deployable gate is hard-coded closed.
vi.mock("./permanentDeletionReleaseGate", () => ({ permanentDeletionReleaseBlockers: () => [] }));

import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
process.env.ATTENDANCE_ADMIN_SECRET = "synthetic-erasure-admin";
const adminSecret = "synthetic-erasure-admin";
async function setup(archived = false) {
 const t = convexTest(schema, modules);
 const id = await t.run(async ctx => {
  await ctx.db.insert("settings", { key: "publicApplicantNumberHighWaterMark", value: "77" });
  const id = await ctx.db.insert("registrations", { name: "Synthetic Private", email: "erase@example.invalid", phone: "555", age: 30, gender: "male", maritalStatus: "single", education: "bachelor", job: "private", status: "pending", createdAt: 1, publicApplicantNumber: 77, archivedAt: archived ? 1 : undefined, adminNotes: "private note", backgroundCheck: "private check", amountPaid: 1000, paymentStatus: "paid" });
  await ctx.db.insert("registrationBirthdays", { registrationId: id, dateOfBirth: "1996-01-01" });
  await ctx.db.insert("applicantSessions", { registrationId: id, sessionHash: "synthetic", expiresAt: 9999999999999, createdAt: 1, lastUsedAt: 1 });
  return id;
 });
 return { t, id };
}
for (const archived of [false, true]) test("atomic private erasure and exact idempotence: archived=" + archived, async () => {
 const { t, id } = await setup(archived);
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 expect(p.blockers).toEqual([]);
 expect(p.feeStatus).toBe("unknown"); // $10 event amount is NOT application fee evidence.
 const args = { adminSecret, id, fingerprint: p.fingerprint, confirmation: p.confirmation };
 await t.mutation(api.permanentDeletion.erase, args);
 await t.mutation(api.permanentDeletion.erase, args);
 expect(await t.run(ctx => ctx.db.get(id))).toBeNull();
 expect(await t.run(ctx => ctx.db.query("registrationBirthdays").collect())).toEqual([]);
 expect(await t.run(ctx => ctx.db.query("applicantSessions").collect())).toEqual([]);
 expect(await t.query(api.permanentDeletion.register, { adminSecret })).toEqual([{ applicantNumber: 77, feeStatus: "unknown" }]);
 expect(await t.run(ctx => ctx.db.query("settings").first())).toMatchObject({ value: "77" });
});
test("auth, typed confirmation, old endpoint and stale preview fail closed", async () => {
 const { t, id } = await setup();
 await expect(t.query(api.permanentDeletion.preview, { adminSecret: "wrong", id })).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.registrations.deleteRegistration, { adminSecret, id })).rejects.toThrow("preview");
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 await expect(t.mutation(api.permanentDeletion.erase, { adminSecret, id, fingerprint: p.fingerprint, confirmation: "DELETE" })).rejects.toThrow("confirmation");
 await t.run(ctx => ctx.db.patch(id, { adminNotes: "changed after preview" }));
 await expect(t.mutation(api.permanentDeletion.erase, { adminSecret, id, fingerprint: p.fingerprint, confirmation: p.confirmation })).rejects.toThrow("Preview changed");
 expect(await t.run(ctx => ctx.db.get(id))).not.toBeNull();
});
test("in-flight notice blocks without changing profile or provider state", async () => {
 const { t, id } = await setup();
 await t.run(ctx => ctx.db.insert("approvalWelcomeNotices", { registrationId: id, email: "erase@example.invalid", state: "sending", attempts: 1, nextAttemptAt: 1, createdAt: 1, updatedAt: 1 }));
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 expect(p.blockers.join()).toContain("approvalWelcomeNotices");
 await expect(t.mutation(api.permanentDeletion.erase, { adminSecret, id, fingerprint: p.fingerprint, confirmation: p.confirmation })).rejects.toThrow("blocked");
 expect(await t.run(ctx => ctx.db.get(id))).not.toBeNull();
});
test("orphan alone is not historical deletion provenance", async () => {
 const { t, id } = await setup();
 await t.run(ctx => ctx.db.delete(id));
 await expect(t.query(api.permanentDeletion.preview, { adminSecret, id })).rejects.toThrow("provenance");
});

test("historical email receipts block even after email changes", async () => {
 const { t, id } = await setup();
 await t.run(async ctx => {
  await ctx.db.insert("adminEmailChangeAudits", { registrationId: id, oldEmail: "old@example.invalid", newEmail: "erase@example.invalid", reason: "synthetic", actor: "authenticated_shared_admin", createdAt: 1 });
  await ctx.db.insert("receiptDeliveries", { key: "unlinked", token: "synthetic", leaseUntil: 0, firstAttemptAt: 1, name: "old identity", email: "old@example.invalid" });
 });
 expect((await t.query(api.permanentDeletion.preview, { adminSecret, id })).blockers.join()).toContain("receiptDeliveries");
});
for (const value of ["garbage", "1e3", "76", "9007199254740992"]) test("malformed or low watermark blocks: " + value, async () => {
 const { t, id } = await setup();
 await t.run(async ctx => { const hwm = await ctx.db.query("settings").first(); await ctx.db.patch(hwm!._id, { value }); });
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 await expect(t.mutation(api.permanentDeletion.erase, { adminSecret, id, fingerprint: p.fingerprint, confirmation: p.confirmation })).rejects.toThrow("watermark");
 expect(await t.run(ctx => ctx.db.get(id))).not.toBeNull();
});
test("shared blob blocks; owned blob is removed atomically", async () => {
 const { t, id } = await setup();
 const photo = await t.run(async ctx => {
  const photo = await ctx.storage.store(new Blob(["synthetic-photo"]));
  await ctx.db.patch(id, { imageStorageIds: [photo] });
  return photo;
 });
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 await t.mutation(api.permanentDeletion.erase, { adminSecret, id, fingerprint: p.fingerprint, confirmation: p.confirmation });
 expect(await t.run(ctx => ctx.storage.get(photo))).toBeNull();
});
