import { afterEach, beforeEach, expect, test, vi } from "vitest";
vi.mock("./permanentDeletionReleaseGate", () => ({ permanentDeletionReleaseBlockers: () => [] }));
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import schema from "./schema";
import { modules } from "./test.setup";
import { stepJob, tick } from "./deletionExecutor";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
const mutation = (name: string) => makeFunctionReference<"mutation">(name);
const secret = "fault-fixture-only";
type T = ReturnType<typeof convexTest>;
const active: T[] = [];
beforeEach(() => { vi.useFakeTimers(); vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret); });
async function drain(t: T) { await t.finishAllScheduledFunctions(() => vi.runAllTimers()); }
afterEach(async () => { for (const t of active.splice(0)) await drain(t); vi.useRealTimers(); vi.unstubAllEnvs(); });
const control = (t: T, name: string, jobId: Id<"deletionJobs">) => t.mutation(mutation("permanentDeletion:" + name), {adminSecret: secret, jobId});
async function fixture(relations = false) {
 const t = convexTest(schema, modules); active.push(t);
 const ids = await t.run(async ctx => {
  await ctx.db.insert("settings", {key:"publicApplicantNumberHighWaterMark",value:"77"});
  const person = {name:"Synthetic",email:"fault@example.invalid",phone:"555",age:30,gender:"male" as const,maritalStatus:"single",education:"bachelor",job:"test",status:"pending" as const,createdAt:1};
  const id = await ctx.db.insert("registrations", {...person, publicApplicantNumber:77});
  const session = await ctx.db.insert("applicantSessions", {registrationId:id,sessionHash:"synthetic",expiresAt:99,createdAt:1});
  let match: Id<"matches"> | undefined;
  if (relations) {
   const other = await ctx.db.insert("registrations", {...person,email:"other@example.invalid"});
   match = await ctx.db.insert("matches", {maleRegistrationId:id,femaleRegistrationId:other,interestType:"mutual_interest",status:"contact_shared",createdAt:1,updatedAt:1});
  }
  return {id,session,match};
 });
 const jobId = await t.mutation(mutation("deletionExecutor:begin"), {id:ids.id,confirmation:"DELETE 77"}) as Id<"deletionJobs">;
 await drain(t);
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("ready");
 return {t,jobId,...ids};
}
async function execute(t:T,jobId:Id<"deletionJobs">) {
 const job=await t.run(ctx=>ctx.db.get(jobId));
 await t.mutation(mutation("permanentDeletion:execute"),{adminSecret:secret,jobId,confirmation:"DELETE 77",fingerprint:job!.fingerprint});
}
test("later corrupt manifest rolls back earlier deletion AND relationship/postFingerprint; thrown block survives pause",async()=>{
 const {t,jobId,id,session,match}=await fixture(true);
 const original=await t.run(async ctx=>({session:await ctx.db.get(session),match:await ctx.db.get(match!),entries:await ctx.db.query("deletionManifest").collect()}));
 const entries=original.entries;
 expect(entries.findIndex(e=>e.rowId===session)).toBeLessThan(entries.findIndex(e=>e.rowId===id));
 expect(entries.findIndex(e=>e.rowId===match)).toBeLessThan(entries.findIndex(e=>e.rowId===id));
 await execute(t,jobId);
 await t.run(ctx=>ctx.db.patch(entries.find(e=>e.rowId===id)!._id,{fingerprint:"corrupted-later-entry"}));
 await drain(t);
 const job=await t.run(ctx=>ctx.db.get(jobId));
 expect(job).toMatchObject({phase:"execute",runnerState:"blocked",applied:0,cursor:null});
 expect(await t.run(ctx=>ctx.db.get(session))).toEqual(original.session);
 expect(await t.run(ctx=>ctx.db.get(match!))).toEqual(original.match);
 expect((await t.run(ctx=>ctx.db.get(entries.find(e=>e.rowId===match)!._id)))?.postFingerprint).toBeUndefined();
 await control(t,"pause",jobId);
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");
 await expect(control(t,"retry",jobId)).rejects.toThrow("Evidence blocked");
 await control(t,"reconcile",jobId); await drain(t);
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");
});

test("transient boundary consumes epochs, persists exponential delays, sanitizes payload and exhausts at four attempts",async()=>{
 const job: Record<string,unknown>={_id:"job",phase:"photos",runnerState:"running",runnerEpoch:1,runnerSteps:0,runnerDeadlineAt:Date.now()+1800000,retryCount:0};
 const runMutation=vi.fn(async()=>{throw new Error("Transient storage failure: bearer synthetic-secret private@example.invalid");});
 const schedule=vi.fn();
 const ctx={db:{get:async()=>job,query:()=>({withIndex:()=>({unique:async()=>({activeJobId:"job"})})}),patch:async(_id:unknown,patch:object)=>Object.assign(job,patch)},runMutation,scheduler:{runAfter:schedule}};
 const handler=(tick as unknown as {_handler:(ctx:unknown,args:unknown)=>Promise<unknown>})._handler;
 for(let attempt=0;attempt<4;attempt++) {
  const epoch=job.runnerEpoch;const now=Date.now(); await handler(ctx,{jobId:"job",epoch});
  expect(job.runnerEpoch).toBe(Number(epoch)+1);expect(job.runnerSteps).toBe(attempt+1);
  expect(job.runnerError).toBe("Transient backend failure");
  const snapshot=JSON.stringify(job);const calls=schedule.mock.calls.length;
  await handler(ctx,{jobId:"job",epoch}); expect(JSON.stringify(job)).toBe(snapshot);expect(schedule).toHaveBeenCalledTimes(calls);
  if(attempt<3) {const delay=[2000,4000,8000][attempt];expect(job.runnerNextAt).toBe(now+delay);expect(schedule.mock.calls[attempt][0]).toBe(delay);vi.advanceTimersByTime(delay);}
 }
 expect(job.runnerState).toBe("paused");expect(job.runnerNextAt).toBeUndefined();expect(runMutation).toHaveBeenCalledTimes(4);expect(schedule).toHaveBeenCalledTimes(3);
 expect(JSON.stringify(job)).not.toContain("synthetic-secret");
});

test("lost ownership becomes visibly non-running without altering foreign lock",async()=>{
 const {t,jobId}=await fixture();await execute(t,jobId);
 await t.run(async ctx=>{const lock=await ctx.db.query("deletionMaintenance").first();await ctx.db.patch(lock!._id,{activeJobId:"foreign-owner"});});
 await drain(t);
 const status=await t.query(makeFunctionReference<"query">("permanentDeletion:status"),{adminSecret:secret,jobId});
 expect(status.runnerState).toBe("blocked");expect(status.runnerNextAt).toBeNull();
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe("foreign-owner");
});

test("storage failure after an earlier blob leaves cursor unchanged and replay tolerates absent first blob",async()=>{
 const {t,jobId}=await fixture();await execute(t,jobId);await control(t,"pause",jobId);await drain(t);
 await t.mutation(mutation("deletionExecutor:step"),{jobId});
 await t.run(async ctx=>{for(const value of ["photo-a","photo-b"])await ctx.db.insert("deletionKeys",{jobId,value,kind:"photo"});});
 const removed=new Set<string>();const attempts:string[]=[];let fail=true;
 const storage={delete:async(id:string)=>{attempts.push(id);if(removed.has(id))throw new Error("Storage object not found");if(id==="photo-b"&&fail)throw new Error("Transient storage failure: private payload");removed.add(id);},getUrl:async(id:string)=>removed.has(id)?null:"synthetic"};
 // Direct exported helper boundary: external storage state intentionally is NOT rolled back.
 await expect(t.run(ctx=>stepJob({...ctx,storage} as unknown as MutationCtx,{jobId}))).rejects.toThrow("Transient storage failure");
 expect(removed.has("photo-a")).toBe(true);expect(removed.has("photo-b")).toBe(false);
 expect(await t.run(ctx=>ctx.db.get(jobId))).toMatchObject({phase:"photos",cursor:null});
 fail=false;await t.run(ctx=>stepJob({...ctx,storage} as unknown as MutationCtx,{jobId}));
 expect(attempts).toEqual(["photo-a","photo-b","photo-b"]);
 expect(await t.run(ctx=>ctx.db.get(jobId))).toMatchObject({phase:"verify",cursor:null});
 // Remove synthetic keys before real scheduled verification; no fake IDs sent to storage.
 await t.run(async ctx=>{for(const k of await ctx.db.query("deletionKeys").collect())if(k.kind==="photo")await ctx.db.delete(k._id);});
 await control(t,"resume",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");
});

test("ledger commit and both cleanup table interruptions resume without duplicate ledger or early unlock",async()=>{
 const {t,jobId}=await fixture();await execute(t,jobId);await control(t,"pause",jobId);await drain(t);
 for(let n=0;n<200;n++){const job=await t.run(ctx=>ctx.db.get(jobId));if(job?.phase==="cleanup")break;await t.mutation(mutation("deletionExecutor:step"),{jobId});}
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("cleanup");
 const assertFence=async()=>expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe(jobId);
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);await assertFence();
 // Inject after the first actual deletion, requiring mutation rollback in each staging table.
 for(const table of ["deletionKeys","deletionManifest"] as const){
  if(table==="deletionManifest")await t.mutation(mutation("deletionExecutor:step"),{jobId});
  const before=await t.run(ctx=>ctx.db.query(table).collect());expect(before.length).toBeGreaterThan(0);
  await expect(t.run(ctx=>{let count=0;const db=new Proxy(ctx.db,{get(target,prop){if(prop==="delete")return async(id:Id<typeof table>)=>{await target.delete(id);if(++count===1)throw new Error("synthetic interruption");};const value=Reflect.get(target,prop);return typeof value==="function"?value.bind(target):value;}});return stepJob({...ctx,db} as MutationCtx,{jobId});})).rejects.toThrow("synthetic interruption");
  expect(await t.run(ctx=>ctx.db.query(table).collect())).toEqual(before);await assertFence();
  await t.mutation(mutation("deletionExecutor:step"),{jobId});await assertFence();
 }
 await control(t,"resume",jobId);await drain(t);
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);
 expect(await t.run(ctx=>ctx.db.query("deletionKeys").collect())).toHaveLength(0);expect(await t.run(ctx=>ctx.db.query("deletionManifest").collect())).toHaveLength(0);
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBeUndefined();
});

test("concurrent controller resumes and stale deliveries converge to one deletion ledger",async()=>{
 const {t,jobId}=await fixture();await execute(t,jobId);
 const stale=(await t.run(ctx=>ctx.db.get(jobId)))!.runnerEpoch!;
 await Promise.all([control(t,"resume",jobId),control(t,"pause",jobId)]);
 const checkpoint=await t.run(ctx=>ctx.db.get(jobId));
 await t.mutation(mutation("deletionExecutor:tick"),{jobId,epoch:stale});expect(await t.run(ctx=>ctx.db.get(jobId))).toEqual(checkpoint);
 await control(t,"resume",jobId);await drain(t);
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);
});
