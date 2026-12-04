import { beforeEach, afterEach } from "vitest";
// Manual page fixtures hold scheduled ticks; scheduler behavior has its own drained suite.
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
// Synthetic mechanics only. Production hard gate is tested separately.
import { vi, test, expect } from "vitest";
vi.mock("./permanentDeletionReleaseGate",()=>({permanentDeletionReleaseBlockers:()=>[]}));
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import schema from "./schema";
import { modules } from "./test.setup";
import type { Id } from "./_generated/dataModel";
const begin=makeFunctionReference<"mutation",{id:Id<"registrations">;confirmation:string},Id<"deletionJobs">>("deletionExecutor:begin");
const step=makeFunctionReference<"mutation",{jobId:Id<"deletionJobs">},string>("deletionExecutor:step");
const execute=makeFunctionReference<"mutation",{jobId:Id<"deletionJobs">;fingerprint:string},null>("deletionExecutor:execute");
const cancel=makeFunctionReference<"mutation",{jobId:Id<"deletionJobs">},null>("deletionExecutor:cancel");
async function setup(){const t=convexTest(schema,modules); const id=await t.run(async ctx=>{
 await ctx.db.insert("settings",{key:"publicApplicantNumberHighWaterMark",value:"77"});
 return await ctx.db.insert("registrations",{name:"Synthetic",email:"erase@example.invalid",phone:"555",age:30,gender:"male",maritalStatus:"single",education:"bachelor",job:"test",status:"pending",createdAt:1,publicApplicantNumber:77});
});return {t,id};}
async function until(t:ReturnType<typeof convexTest>,jobId:Id<"deletionJobs">,phase:string){for(let i=0;i<3000;i++){const result=await t.mutation(step,{jobId});if(result===phase)return;if(result==="blocked")throw new Error(JSON.stringify(await t.run(ctx=>ctx.db.get(jobId))));}throw new Error("bounded test driver exhausted");}
test("12600 owned rows: immutable manifest, interrupted/resumed execution and complete postchecks",async()=>{
 const {t,id}=await setup();
 for(let batch=0;batch<126;batch++) await t.run(async ctx=>{for(let n=0;n<100;n++)await ctx.db.insert("applicantSessions",{registrationId:id,sessionHash:"s"+batch+"-"+n,expiresAt:99,createdAt:1});});
 const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});
 await expect(t.mutation(begin,{id,confirmation:"DELETE 77"})).rejects.toThrow("already active");
 await expect(t.mutation(makeFunctionReference<"mutation">("settings:set"),{key:"racing-writer",value:"x"})).rejects.toThrow("writes are fenced");
 await until(t,jobId,"ready");
 const job=await t.run(ctx=>ctx.db.get(jobId));expect(job!.scanned).toBeGreaterThan(12461);
 await expect(t.mutation(execute,{jobId,fingerprint:"stale"})).rejects.toThrow("fingerprint");
 await t.mutation(execute,{jobId,fingerprint:job!.fingerprint});
 for(let i=0;i<5;i++)await t.mutation(step,{jobId});
 const interrupted=await t.run(ctx=>ctx.db.get(jobId));expect(interrupted!.applied).toBe(160);
 await expect(t.mutation(cancel,{jobId})).rejects.toThrow("cannot be cancelled");
 await until(t,jobId,"done");await t.mutation(step,{jobId});
 expect(await t.run(ctx=>ctx.db.get(id))).toBeNull();
 expect(await t.run(ctx=>ctx.db.query("applicantSessions").first())).toBeNull();
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);
 expect(await t.run(ctx=>ctx.db.query("deletionMaintenance").first())).toMatchObject({key:"global"});
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))!.activeJobId).toBeUndefined();
},120000);
test("manifest tampering fails transaction and retains fence",async()=>{
 const {t,id}=await setup();const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});await until(t,jobId,"ready");
 const job=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(execute,{jobId,fingerprint:job!.fingerprint});
 await t.run(ctx=>ctx.db.patch(id,{name:"rogue writer"}));
 await expect(t.mutation(step,{jobId})).rejects.toThrow("Manifest changed");
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))!.activeJobId).toBe(jobId);
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").first())).toBeNull();
});
test("late historical alias blocks without destructive writes",async()=>{
 const {t,id}=await setup();
 await t.run(async ctx=>{for(let n=0;n<70;n++)await ctx.db.insert("adminEmailChangeAudits",{registrationId:id,oldEmail:"old"+n+"@example.invalid",newEmail:"erase@example.invalid",actor:"authenticated_shared_admin",reason:"synthetic",createdAt:1});await ctx.db.insert("settings",{key:"copied",value:"old69@example.invalid"});});
 const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});await until(t,jobId,"blocked");
 expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();await t.mutation(cancel,{jobId});
});

for (const shared of [false,true]) test("photo ownership and storage postcheck shared="+shared,async()=>{
 const {t,id}=await setup();const photo=await t.run(async ctx=>{const photo=await ctx.storage.store(new Blob(["synthetic"]));await ctx.db.patch(id,{imageStorageIds:[photo]});if(shared)await ctx.db.insert("settings",{key:"shared-photo",value:photo});return photo;});
 const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});
 if(shared){await until(t,jobId,"blocked");expect(await t.run(async ctx=>(await ctx.storage.get(photo))!==null)).toBe(true);return;}
 await until(t,jobId,"ready");const job=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(execute,{jobId,fingerprint:job!.fingerprint});await until(t,jobId,"done");expect(await t.run(ctx=>ctx.storage.get(photo))).toBeNull();
});
test("postcheck detects an out-of-protocol residual and never releases fence",async()=>{
 const {t,id}=await setup();const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});await until(t,jobId,"ready");const job=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(execute,{jobId,fingerprint:job!.fingerprint});
 await t.mutation(step,{jobId});await t.mutation(step,{jobId});
 await t.run(ctx=>ctx.db.insert("settings",{key:"rogue",value:id}));await until(t,jobId,"blocked");
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))!.activeJobId).toBe(jobId);
 await expect(t.mutation(cancel,{jobId})).rejects.toThrow("cannot be cancelled");expect(await t.run(ctx=>ctx.db.query("deletedApplicants").first())).toBeNull();
});

test("both retirement watermarks checked again at destructive transition",async()=>{
 const {t,id}=await setup();await t.run(async ctx=>{await ctx.db.patch(id,{applicantNumber:88});await ctx.db.insert("settings",{key:"applicantNumberHighWaterMark",value:"87"});});
 await expect(t.mutation(begin,{id,confirmation:"DELETE 77"})).rejects.toThrow("watermark");
 await t.run(async ctx=>{const hwm=await ctx.db.query("settings").withIndex("by_key",q=>q.eq("key","applicantNumberHighWaterMark")).unique();await ctx.db.patch(hwm!._id,{value:"88"});});
 const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});await until(t,jobId,"ready");
 const job=await t.run(ctx=>ctx.db.get(jobId));await t.run(async ctx=>{const hwm=await ctx.db.query("settings").withIndex("by_key",q=>q.eq("key","publicApplicantNumberHighWaterMark")).unique();await ctx.db.patch(hwm!._id,{value:"76"});});
 await expect(t.mutation(execute,{jobId,fingerprint:job!.fingerprint})).rejects.toThrow("watermark");expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});

test("late upload-owned photo pages are erased and staging purged",async()=>{
 const {t,id}=await setup();const photos=await t.run(async ctx=>{const ids:Id<"_storage">[]=[];for(let n=0;n<65;n++){const storageId=await ctx.storage.store(new Blob(["synthetic"+n]));ids.push(storageId);await ctx.db.insert("photoUploads",{registrationId:id,storageId,createdAt:1});}return ids;});
 const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});await until(t,jobId,"ready");const job=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(execute,{jobId,fingerprint:job!.fingerprint});await until(t,jobId,"done");
 for(const photo of photos)expect(await t.run(ctx=>ctx.storage.get(photo))).toBeNull();expect(await t.run(ctx=>ctx.db.query("deletionKeys").first())).toBeNull();expect(await t.run(ctx=>ctx.db.query("deletionManifest").first())).toBeNull();
});

test("schema drift at ready cannot enter irreversible phase",async()=>{
 const {t,id}=await setup();const jobId=await t.mutation(begin,{id,confirmation:"DELETE 77"});await until(t,jobId,"ready");
 const job=await t.run(ctx=>ctx.db.get(jobId));
 const {v}=await import("convex/values");const fields=schema.tables.settings.validator.fields as unknown as Record<string,unknown>;
 fields.unreviewedSnapshot=v.optional(v.string());
 try {await expect(t.mutation(execute,{jobId,fingerprint:job!.fingerprint})).rejects.toThrow("Schema changed");}
 finally {delete fields.unreviewedSnapshot;}
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.destructiveStarted).toBeUndefined();
 await t.mutation(cancel,{jobId});await until(t,jobId,"cancelled");expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});
