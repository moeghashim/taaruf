import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import schema from "./schema";
import { modules } from "./test.setup";
import { api } from "./_generated/api";
const adminSecret = "synthetic-only";
const tokenHash = "a".repeat(64);
beforeEach(() => { vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret); vi.useFakeTimers(); vi.setSystemTime(1800000000000); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
async function fixture() {
 const t = convexTest(schema, modules);
 const ownerRegistrationId = await t.run(ctx => ctx.db.insert("registrations", { name: "Private name", email: "private@example.invalid", phone: "5550100", age: 30, gender: "male", maritalStatus: "single", education: "Private college", job: "Private employer", status: "approved", profileCompletionStatus: "completed", photoSharingPermission: "yes", adminNotes: "Private note", shareableBio: "private@example.invalid", createdAt: Date.now() }));
 const args = { adminSecret, ownerRegistrationId, tokenHash, ownerConsentConfirmed: true };
 const get = () => t.query(api.externalProfileShares.read, { adminSecret, tokenHash });
 return { t, args, get, ownerRegistrationId };
}
test("admin auth protects issuance, reads and revocation", async () => {
 const {t,args} = await fixture();
 for(const secret of [undefined,"wrong"]) await expect(t.mutation(api.externalProfileShares.issue,{...args,adminSecret:secret})).rejects.toThrow("Unauthorized");
 const {id} = await t.mutation(api.externalProfileShares.issue,args);
 await expect(t.query(api.externalProfileShares.read,{tokenHash})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.externalProfileShares.revoke,{id})).rejects.toThrow("Unauthorized");
});
test("seven-day default, exact expiry and minimal independent privacy projection", async () => {
 const {t,args,get} = await fixture();
 const {expiresAt} = await t.mutation(api.externalProfileShares.issue,args);
 expect(expiresAt).toBe(1800604800000);
 expect(await get()).toEqual({expiresAt:1800604800000,profile:{age:30,gender:"male",prayerCommitment:null}});
 vi.setSystemTime(1800604799999); expect(await get()).not.toBeNull();
 vi.setSystemTime(1800604800000); expect(await get()).toBeNull();
});
test("rejects excessive, fractional, nonpositive expiry and missing consent atomically", async () => {
 const {t,args} = await fixture();
 for(const lifetimeMs of [0,-1,604800001,1.5,Infinity]) await expect(t.mutation(api.externalProfileShares.issue,{...args,lifetimeMs})).rejects.toThrow();
 await expect(t.mutation(api.externalProfileShares.issue,{...args,ownerConsentConfirmed:false})).rejects.toThrow();
 expect(await t.run(ctx=>ctx.db.query("externalProfileShares").collect())).toEqual([]);
});
test("revocation is immediate and irreversible through issuance", async () => {
 const {t,args,get} = await fixture(); const {id}=await t.mutation(api.externalProfileShares.issue,args);
 await t.mutation(api.externalProfileShares.revoke,{adminSecret,id}); expect(await get()).toBeNull();
 await expect(t.mutation(api.externalProfileShares.issue,args)).rejects.toThrow("Fresh token");
});
test("archive and restoration never revive a historical grant", async () => {
 const {t,args,get,ownerRegistrationId} = await fixture(); await t.mutation(api.externalProfileShares.issue,args);
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{archivedAt:1800000000001})); expect(await get()).toBeNull();
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{archivedAt:undefined,lastRestoredArchivedAt:1800000000001})); expect(await get()).toBeNull();
});
test("every access rechecks security retirement, approval, completion and consent", async () => {
 const {t,args,get,ownerRegistrationId} = await fixture(); const {id}=await t.mutation(api.externalProfileShares.issue,args);
 for(const patch of [{securityRetiredAt:1},{status:"pending" as const},{profileCompletionStatus:"in_progress" as const}]) {
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,patch)); expect(await get()).toBeNull();
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{securityRetiredAt:undefined,status:"approved",profileCompletionStatus:"completed"}));
 }
 await t.run(ctx=>ctx.db.patch(id,{consentRevokedAt:Date.now()})); expect(await get()).toBeNull();
});
