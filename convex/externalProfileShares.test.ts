import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import schema from "./schema";
import { modules } from "./test.setup";
import { api, internal } from "./_generated/api";
const adminSecret = "synthetic-only";
const tokenHash = "a".repeat(64);
beforeEach(() => { vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret); vi.useFakeTimers(); vi.setSystemTime(1800000000000); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
async function fixture() {
 const t = convexTest(schema, modules);
 const ownerRegistrationId = await t.run(ctx => ctx.db.insert("registrations", { publicApplicantNumber: 338, applicantNumber: 340, name: "Private name", email: "private@example.invalid", phone: "5550100", age: 30, gender: "male", maritalStatus: "single", education: "Private college", job: "Private employer", status: "approved", profileCompletionStatus: "completed", photoSharingPermission: "yes", adminNotes: "Private note", shareableBio: "private@example.invalid", createdAt: Date.now() }));
 const decoyRegistrationId = await t.run(ctx => ctx.db.insert("registrations", { publicApplicantNumber: 336, applicantNumber: 338, name: "Decoy", email: "decoy@example.invalid", phone: "5550101", age: 44, gender: "female", maritalStatus: "single", education: "Private college", job: "Private employer", status: "approved", profileCompletionStatus: "completed", createdAt: Date.now() }));
 const args = { adminSecret, tokenHash, ownerConsentConfirmed: true };
 const get = () => t.mutation(api.externalProfileShares.read, { adminSecret, tokenHash });
 return { t, args, get, ownerRegistrationId, decoyRegistrationId };
}
test("admin auth protects issuance and reads", async () => {
 const {t,args} = await fixture();
 for(const secret of [undefined,"wrong"]) await expect(t.mutation(internal.externalProfileShares.issue338,{...args,adminSecret:secret})).rejects.toThrow("Unauthorized");
 await t.mutation(internal.externalProfileShares.issue338,args);
 await expect(t.mutation(api.externalProfileShares.read,{tokenHash})).rejects.toThrow("Unauthorized");
});
test("fixed seven-day lifetime, exact expiry and minimal independent privacy projection", async () => {
 const {t,args,get} = await fixture();
 const {expiresAt} = await t.mutation(internal.externalProfileShares.issue338,args);
 expect(expiresAt).toBe(1800604800000);
 expect(await get()).toEqual({expiresAt:1800604800000,photoCount:0,profile:{name:"Private name",bio:null,career:"Private employer",lookingFor:[],age:30,gender:"male",prayerCommitment:null}});
 vi.setSystemTime(1800604799999); expect(await get()).not.toBeNull();
 vi.setSystemTime(1800604800000); expect(await get()).toBeNull();
});
test("requires consent and scopes issuance exclusively to applicant338", async () => {
 const {t,args,ownerRegistrationId} = await fixture();
 await expect(t.mutation(internal.externalProfileShares.issue338,{...args,ownerConsentConfirmed:false})).rejects.toThrow();
 await t.run(ctx=>ctx.db.delete(ownerRegistrationId));
 await expect(t.mutation(internal.externalProfileShares.issue338,args)).rejects.toThrow("Profile unavailable");
 expect(await t.run(ctx=>ctx.db.query("externalProfileShares").collect())).toEqual([]);
});
test("duplicate tokens cannot extend issuance", async () => {
 const {t,args}=await fixture();await t.mutation(internal.externalProfileShares.issue338,args);
 await expect(t.mutation(internal.externalProfileShares.issue338,args)).rejects.toThrow("Fresh token");
});
test("archive and restoration never revive a historical grant", async () => {
 const {t,args,get,ownerRegistrationId} = await fixture(); await t.mutation(internal.externalProfileShares.issue338,args);
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{archivedAt:1800000000001})); expect(await get()).toBeNull();
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{archivedAt:undefined,lastRestoredArchivedAt:1800000000001})); expect(await get()).toBeNull();
});
test("every access rechecks security retirement, approval, completion and consent", async () => {
 const {t,args,get,ownerRegistrationId} = await fixture(); const {id}=await t.mutation(internal.externalProfileShares.issue338,args);
 for(const patch of [{securityRetiredAt:1},{status:"pending" as const},{profileCompletionStatus:"in_progress" as const}]) {
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,patch)); expect(await get()).toBeNull();
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{securityRetiredAt:undefined,status:"approved",profileCompletionStatus:"completed"}));
 }
 await t.run(ctx=>ctx.db.patch(id,{consentRevokedAt:Date.now()})); expect(await get()).toBeNull();
});
test("public Applicant #338 owns the grant despite conflicting legacy numbers", async () => {
 const {t,args,get,ownerRegistrationId,decoyRegistrationId} = await fixture();
 const {id} = await t.mutation(internal.externalProfileShares.issue338,args);
 expect((await t.run(ctx=>ctx.db.get(id)))?.ownerRegistrationId).toBe(ownerRegistrationId);
 expect(await get()).toEqual({expiresAt:1800604800000,photoCount:0,profile:{name:"Private name",bio:null,career:"Private employer",lookingFor:[],age:30,gender:"male",prayerCommitment:null}});
 await t.run(ctx=>ctx.db.patch(id,{ownerRegistrationId:decoyRegistrationId}));
 expect(await get()).toBeNull();
});
test("issuance rejects a configurable early expiry without creating a grant", async () => {
 const {t,args} = await fixture();
 const earlyExpiryArgs = {...args,expiresAt:1800000000001};
 await expect(t.mutation(internal.externalProfileShares.issue338,earlyExpiryArgs)).rejects.toThrow();
 expect(await t.run(ctx=>ctx.db.query("externalProfileShares").collect())).toEqual([]);
});

test("requested text maps actual fields and withholds embedded contacts", async () => {
 const {t,args,get,ownerRegistrationId} = await fixture();
 await t.mutation(internal.externalProfileShares.issue338,args);
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{name:"Synthetic Person",shareableBio:"Enjoys reading",job:"Engineer",spouseRequirement1:"Kind",spouseRequirement2:"Patient",spouseRequirement3:"Thoughtful"}));
 expect((await get())?.profile).toEqual({name:"Synthetic Person",bio:"Enjoys reading",career:"Engineer",lookingFor:["Kind","Patient","Thoughtful"],age:30,gender:"male",prayerCommitment:null});
 for (const contact of ["mail@example.invalid", "https://example.invalid", "+1 (555) 010-1234"]) {
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{shareableBio:contact,job:contact,spouseRequirement1:contact}));
  expect((await get())?.profile).toMatchObject({bio:null,career:null,lookingFor:["Patient","Thoughtful"]});
 }
});

const provenance = { reporter: "Layla", statement: "reports applicant consent", messageId: "7897", inReplyTo: "7895", reportedAt: "2026-12-03T21:39:00Z" } as const;
async function photoFixture() {
 const f = await fixture();
 const storageId = await f.t.run(ctx => ctx.storage.store(new Blob(["synthetic image"], {type:"image/png"})));
 await f.t.run(ctx=>ctx.db.patch(f.ownerRegistrationId,{imageStorageIds:[storageId]}));
 const grant = await f.t.mutation(internal.externalProfileShares.issue338,f.args);
 const consent = {adminSecret,grantId:grant.id,tokenHash,expectedExpiresAt:grant.expiresAt,...provenance};
 const media = (imageIndex=0) => f.t.mutation(api.externalProfileShares.read,{adminSecret,tokenHash,imageIndex});
 return {...f,grant,consent,media};
}
test("external consent is append-once, exact-grant scoped and never changes owner permission or expiry",async()=>{
 const {t,grant,consent,ownerRegistrationId,media,get}=await photoFixture();
 const ownerBefore=await t.run(ctx=>ctx.db.get(ownerRegistrationId));
 expect(await media()).toBeNull();
 for(const adminSecret of [undefined,"wrong"]) await expect(t.mutation(internal.externalProfileShares.record338PhotoConsent,{...consent,adminSecret})).rejects.toThrow("Unauthorized");
 for(const patch of [{tokenHash:"b".repeat(64)},{expectedExpiresAt:grant.expiresAt+1}]) await expect(t.mutation(internal.externalProfileShares.record338PhotoConsent,{...consent,...patch})).rejects.toThrow();
 expect(await t.mutation(internal.externalProfileShares.record338PhotoConsent,consent)).toEqual({recorded:true});
 const after=await t.run(ctx=>ctx.db.get(grant.id));
 expect(after?.externalPhotoConsent).toEqual({...provenance,recordedAt:1800000000000,actor:"authenticated_shared_admin"});
 vi.setSystemTime(1800000001000);
 expect(await t.mutation(internal.externalProfileShares.record338PhotoConsent,consent)).toEqual({recorded:false});
 expect(await t.run(ctx=>ctx.db.get(grant.id))).toEqual(after);
 expect(after?.expiresAt).toBe(1800604800000);
 expect(await t.run(ctx=>ctx.db.get(ownerRegistrationId))).toEqual(ownerBefore);
 expect((await t.run(ctx=>ctx.db.query("externalProfileShares").collect())).length).toBe(1);
 expect(await media()).toMatchObject({expiresAt:1800604800000,imageIndex:0});
 expect(await get()).toMatchObject({photoCount:1});
 expect(JSON.stringify(await get())).not.toContain("storage");
 for(const index of [-1,1,0.5]) expect(await media(index)).toBeNull();
});
test("each media access enforces owner restrictions, revocation and exact expiry",async()=>{
 const {t,grant,consent,ownerRegistrationId,media}=await photoFixture();
 await t.mutation(internal.externalProfileShares.record338PhotoConsent,consent);
 for(const patch of [{photoSharingPermission:"no" as const},{photoSharingPermission:"ask_me_first" as const},{archivedAt:1},{securityRetiredAt:1},{status:"pending" as const},{profileCompletionStatus:"in_progress" as const},{lastRestoredArchivedAt:1800000000001}]) {
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,patch));expect(await media()).toBeNull();
  await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{photoSharingPermission:"yes",archivedAt:undefined,securityRetiredAt:undefined,status:"approved",profileCompletionStatus:"completed",lastRestoredArchivedAt:undefined}));
 }
 for(const patch of [{consentRevokedAt:1},{externalPhotoConsentRevokedAt:1},{ownerConsentConfirmed:false}]) {
  await t.run(ctx=>ctx.db.patch(grant.id,patch));expect(await media()).toBeNull();
  await expect(t.mutation(internal.externalProfileShares.record338PhotoConsent,consent)).rejects.toThrow();
  await t.run(ctx=>ctx.db.patch(grant.id,{consentRevokedAt:undefined,externalPhotoConsentRevokedAt:undefined,ownerConsentConfirmed:true}));
 }
 vi.setSystemTime(grant.expiresAt-1);expect(await media()).not.toBeNull();
 vi.setSystemTime(grant.expiresAt);expect(await media()).toBeNull();
});
