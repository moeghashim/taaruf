import { beforeEach, afterEach } from "vitest";
// Manual page fixtures isolate scheduled ticks; automatic behavior is drained in runner tests.
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
// Synthetic transaction tests only; the deployable gate is hard-coded closed.
vi.mock("./permanentDeletionReleaseGate", () => ({ permanentDeletionReleaseBlockers: () => [] }));

import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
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
async function inventory(t: ReturnType<typeof convexTest>, id: Id<"registrations">) {
 const p = await t.query(api.permanentDeletion.preview, {adminSecret,id});
 const jobId = await t.mutation(api.permanentDeletion.begin,{adminSecret,id,confirmation:p.confirmation});
 await t.finishAllScheduledFunctions(()=>vi.runAllTimers());
 return t.query(api.permanentDeletion.status,{adminSecret,jobId});
}
async function finish(t: ReturnType<typeof convexTest>, id: Id<"registrations">) {
 const job=await inventory(t,id);
 expect(job.phase).toBe("ready");
 await t.mutation(api.permanentDeletion.execute,{adminSecret,jobId:job.jobId,confirmation:job.confirmation,fingerprint:job.fingerprint!});
 await t.finishAllScheduledFunctions(()=>vi.runAllTimers());
 expect((await t.query(api.permanentDeletion.status,{adminSecret,jobId:job.jobId})).phase).toBe("done");
}
for (const archived of [false, true]) test("resumable private erasure and completed retry: archived=" + archived, async () => {
 const { t, id } = await setup(archived);
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 expect(p.blockers).toEqual([]);
 expect(p.feeStatus).toBe("unknown"); // $10 event amount is NOT application fee evidence.
 await finish(t,id);
 expect(await t.run(ctx => ctx.db.get(id))).toBeNull();
 expect(await t.run(ctx => ctx.db.query("registrationBirthdays").collect())).toEqual([]);
 expect(await t.run(ctx => ctx.db.query("applicantSessions").collect())).toEqual([]);
 expect(await t.query(api.permanentDeletion.register, { adminSecret })).toEqual([{ applicantNumber: 77, feeStatus: "unknown" }]);
 expect(await t.run(ctx => ctx.db.query("settings").first())).toMatchObject({ value: "77" });
});
test("auth, typed confirmation and old endpoints fail closed", async () => {
 const {t,id}=await setup();
 await expect(t.query(api.permanentDeletion.preview,{adminSecret:"wrong",id})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.registrations.deleteRegistration,{adminSecret,id})).rejects.toThrow("preview");
 await expect(t.mutation(api.permanentDeletion.begin,{adminSecret,id,confirmation:"DELETE"})).rejects.toThrow("confirmation");
 await expect(t.mutation(api.permanentDeletion.erase,{adminSecret,id,fingerprint:"anything",confirmation:"DELETE 77"})).rejects.toThrow("permanently disabled");
 expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});
test("in-flight notice blocks without changing profile or provider state", async () => {
 const { t, id } = await setup();
 await t.run(ctx => ctx.db.insert("approvalWelcomeNotices", { registrationId: id, email: "erase@example.invalid", state: "sending", attempts: 1, nextAttemptAt: 1, createdAt: 1, updatedAt: 1 }));
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 expect(p.blockers).toEqual([]);
 expect((await inventory(t,id)).blocker).toContain("approvalWelcomeNotices");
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
 expect((await inventory(t,id)).blocker).toContain("receiptDeliveries");
});
for (const value of ["garbage", "1e3", "76", "9007199254740992"]) test("malformed or low watermark blocks: " + value, async () => {
 const { t, id } = await setup();
 await t.run(async ctx => { const hwm = await ctx.db.query("settings").first(); await ctx.db.patch(hwm!._id, { value }); });
 const p = await t.query(api.permanentDeletion.preview, { adminSecret, id });
 await expect(t.mutation(api.permanentDeletion.begin, { adminSecret, id, confirmation: p.confirmation })).rejects.toThrow("watermark");
 expect(await t.run(ctx => ctx.db.get(id))).not.toBeNull();
});
test("owned blob is removed by resumable execution", async () => {
 const { t, id } = await setup();
 const photo = await t.run(async ctx => {
  const photo = await ctx.storage.store(new Blob(["synthetic-photo"]));
  await ctx.db.patch(id, { imageStorageIds: [photo] });
  return photo;
 });
 await finish(t,id);
 expect(await t.run(ctx => ctx.storage.get(photo))).toBeNull();
});

test('structured relationship closes without matching or sending and counterpart sees Deleted applicant', async () => {
 const {t,id}=await setup();
 const {other,interest}=await t.run(async ctx=>{
  const other=await ctx.db.insert('registrations',{name:'Counterpart',email:'other@example.invalid',phone:'556',age:30,gender:'female',maritalStatus:'single',education:'bachelor',job:'synthetic',status:'approved',createdAt:1});
  const event=await ctx.db.insert('events',{title:'Synthetic',eventCode:'synthetic',eventMonth:'2026-12',series:'synthetic',location:'synthetic',startsAt:1,endsAt:2,status:'completed',maleCapacity:1,femaleCapacity:1,createdAt:1,updatedAt:1});
  const interest=await ctx.db.insert('interests',{fromRegistrationId:id,toRegistrationId:other,eventId:event,source:'platform_submission',status:'active',visibility:'admin_actionable',createdAt:1,updatedAt:1});
  await ctx.db.insert('applicantSessions',{registrationId:other,sessionHash:'counterpart-session',expiresAt:Date.now()+60000,createdAt:Date.now(),lastUsedAt:Date.now()});
  return {other,interest};
 });
 const p=await t.query(api.permanentDeletion.preview,{adminSecret,id});
 expect(p.blockers).toEqual([]);
 await finish(t,id);
 expect(await t.run(ctx=>ctx.db.get(interest))).toMatchObject({status:'closed'});
 expect(await t.run(ctx=>ctx.db.get(other))).toMatchObject({name:'Counterpart'});
 const dashboard=await t.query(api.applicantInterests.getDashboard,{sessionHash:'counterpart-session'});
 expect(dashboard.history).toContainEqual(expect.objectContaining({interestId:interest,counterpart:{kind:'deleted',name:'Deleted applicant',canViewProfile:false,canViewPhotos:false,canContact:false,canMatch:false}}));
 expect(await t.run(ctx=>ctx.db.query('matches').collect())).toEqual([]);
 expect(await t.run(ctx=>ctx.db.query('femaleWorkflowDeliveries').collect())).toEqual([]);
});

for (const field of ['adminNotes','matchmakerWithdrawnBy','maleFollowup'] as const) test('secondary identity reference blocks erasure: '+field, async()=>{
 const {t,id}=await setup();
 await t.run(async ctx=>{
  const base={name:'Other',email:'other@example.invalid',phone:'556',age:30,gender:'female' as const,maritalStatus:'single',education:'bachelor',job:'synthetic',status:'pending' as const,createdAt:1};
  const a=await ctx.db.insert('registrations',base),b=await ctx.db.insert('registrations',{...base,email:'another@example.invalid'});
  await ctx.db.insert('matches',{maleRegistrationId:a,femaleRegistrationId:b,interestType:'admin_suggested',status:'new',createdAt:1,updatedAt:1,...(field==='adminNotes'?{adminNotes:'copied '+id}:field==='matchmakerWithdrawnBy'?{matchmakerWithdrawnBy:id}:{maleFollowup:{authorRegistrationId:id,status:'contact_made' as const,updatedAt:1}})});
 });
 const p=await t.query(api.permanentDeletion.preview,{adminSecret,id});
 expect(p.blockers).toEqual([]);
 expect((await inventory(t,id)).phase).toBe('blocked');
});
test('reservation inserted after preview blocks erasure and reservation after erasure fails',async()=>{
 const {t,id}=await setup();
 await t.run(ctx=>ctx.db.insert('outboundSendReservations',{registrationId:id,kind:'login',state:'unresolved',createdAt:1}));
 expect((await inventory(t,id)).phase).toBe('blocked');
 const other=await setup();
 await finish(other.t,other.id);
 await expect(other.t.mutation(api.outboundSendReservations.reserve,{adminSecret,registrationId:other.id,expectedEmail:'erase@example.invalid',capability:{kind:'login',tokenHash:'synthetic'}})).rejects.toThrow('Send unavailable');
});

test("preview is population-independent above 12461 unrelated rows",async()=>{
 const {t,id}=await setup();
 await t.run(async ctx=>{for(let n=0;n<12462;n++) await ctx.db.insert("settings",{key:"unrelated-"+n,value:"no identity"});});
 expect(await t.query(api.permanentDeletion.preview,{adminSecret,id})).toEqual({confirmation:"DELETE 77",blockers:[],applicantNumber:77,feeStatus:"unknown",photos:0});
},30000);
test("singleton recovers lost begin response and survives cancellation cleanup",async()=>{
 const {t,id}=await setup();
 expect(await t.query(api.permanentDeletion.currentJob,{adminSecret})).toBeNull();
 await t.mutation(api.permanentDeletion.begin,{adminSecret,id,confirmation:"DELETE 77"}); // intentionally discard response
 const current=await t.query(api.permanentDeletion.currentJob,{adminSecret});
 expect(Object.keys(current!)).toEqual(["jobId"]);
 const jobId=current!.jobId;
 expect(await t.query(api.permanentDeletion.status,{adminSecret,jobId})).toMatchObject({phase:"keys",confirmation:"DELETE 77"});
 await t.mutation(api.permanentDeletion.cancel,{adminSecret,jobId});
 expect(await t.query(api.permanentDeletion.currentJob,{adminSecret})).toEqual({jobId});
 await t.finishAllScheduledFunctions(()=>vi.runAllTimers());
 expect((await t.query(api.permanentDeletion.status,{adminSecret,jobId})).phase).toBe("cancelled");
 expect(await t.query(api.permanentDeletion.currentJob,{adminSecret})).toBeNull();
 expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});
test("all public controller and register APIs require admin",async()=>{
 const {t,id}=await setup();
 const jobId=await t.mutation(api.permanentDeletion.begin,{adminSecret,id,confirmation:"DELETE 77"});
 const wrong={adminSecret:"wrong"};
 await expect(t.query(api.permanentDeletion.preview,{...wrong,id})).rejects.toThrow("Unauthorized");
 await expect(t.query(api.permanentDeletion.currentJob,wrong)).rejects.toThrow("Unauthorized");
 await expect(t.query(api.permanentDeletion.status,{...wrong,jobId})).rejects.toThrow("Unauthorized");
 await expect(t.query(api.permanentDeletion.register,wrong)).rejects.toThrow("Unauthorized");
 await expect(t.query(api.permanentDeletion.registerPage,{...wrong,paginationOpts:{cursor:null,numItems:10}})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.permanentDeletion.begin,{...wrong,id,confirmation:"DELETE 77"})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.permanentDeletion.resume,{...wrong,jobId})).rejects.toThrow("Unauthorized");
 for (const endpoint of [api.permanentDeletion.resume,api.permanentDeletion.pause,api.permanentDeletion.retry,api.permanentDeletion.reconcile]) await expect(t.mutation(endpoint,{...wrong,jobId})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.permanentDeletion.cancel,{...wrong,jobId})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.permanentDeletion.execute,{...wrong,jobId,confirmation:"DELETE 77",fingerprint:"wrong"})).rejects.toThrow("Unauthorized");
 // erase uses the ordinary writer fence: cancel and drain first to exercise auth.
 await t.mutation(api.permanentDeletion.cancel,{adminSecret,jobId});
 await t.finishAllScheduledFunctions(()=>vi.runAllTimers());
 await expect(t.mutation(api.permanentDeletion.erase,{...wrong,id,confirmation:"DELETE 77",fingerprint:"wrong"})).rejects.toThrow("Unauthorized");
});
test("register pagination exceeds 500 without exposing private bridge fields",async()=>{
 const {t,id}=await setup();
 await t.run(async ctx=>{for(let n=0;n<525;n++)await ctx.db.insert("deletedApplicants",{registrationId:id,applicantNumber:n+1,feeStatus:"unknown",fingerprint:"private",confirmation:"private"});});
 await expect(t.query(api.permanentDeletion.register,{adminSecret})).rejects.toThrow("registerPage");
 let cursor:string|null=null; const rows:unknown[]=[];
 for(let n=0;n<10;n++) {
  const page: {page:{applicantNumber:number|null;feeStatus:string}[];isDone:boolean;continueCursor:string}=await t.query(api.permanentDeletion.registerPage,{adminSecret,paginationOpts:{cursor,numItems:1000}});
  expect(page.page.length).toBeLessThanOrEqual(100);
  for(const row of page.page) expect(Object.keys(row).sort()).toEqual(["applicantNumber","feeStatus"]);
  rows.push(...page.page);if(page.isDone)break;cursor=page.continueCursor;
 }
 expect(rows).toHaveLength(525);
});
