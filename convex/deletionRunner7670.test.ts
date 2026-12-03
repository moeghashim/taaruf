import { vi, test, expect, beforeEach, afterEach } from "vitest";
const gate=vi.hoisted(()=>({closed:false}));
vi.mock("./permanentDeletionReleaseGate",()=>({permanentDeletionReleaseBlockers:()=>gate.closed?["closed"]:[]}));
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import schema from "./schema";
import { modules } from "./test.setup";
import type { Id } from "./_generated/dataModel";
const ref=(name:string)=>makeFunctionReference<"mutation">(name);
const adminSecret="synthetic-runner-secret";
beforeEach(()=>{vi.useFakeTimers();vi.stubEnv("ATTENDANCE_ADMIN_SECRET",adminSecret);gate.closed=false;});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
async function setup(){const t=convexTest(schema,modules);const id=await t.run(async ctx=>{await ctx.db.insert("settings",{key:"publicApplicantNumberHighWaterMark",value:"77"});return ctx.db.insert("registrations",{name:"Synthetic",email:"runner@example.invalid",phone:"555",age:30,gender:"male",maritalStatus:"single",education:"bachelor",job:"test",status:"pending",createdAt:1,publicApplicantNumber:77});});const jobId=await t.mutation(ref("deletionExecutor:begin"),{id,confirmation:"DELETE 77"}) as Id<"deletionJobs">;return {t,id,jobId};}
async function drain(t:ReturnType<typeof convexTest>){
 // convex-test implementation supports a second maxIterations arg absent from its declaration.
 await (t.finishAllScheduledFunctions as (advance:()=>void,max:number)=>Promise<void>)(()=>vi.runAllTimers(),11000);
}
async function control(t:ReturnType<typeof convexTest>,name:string,jobId:Id<"deletionJobs">){return t.mutation(ref("permanentDeletion:"+name),{adminSecret,jobId});}
test("scheduled inventory stops at consent, execute automatically completes and old epochs no-op",async()=>{
 const {t,id,jobId}=await setup();await drain(t);let j=await t.run(ctx=>ctx.db.get(jobId));expect(j?.phase).toBe("ready");expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
 await t.mutation(ref("permanentDeletion:execute"),{adminSecret,jobId,confirmation:"DELETE 77",fingerprint:j!.fingerprint});await drain(t);
 j=await t.run(ctx=>ctx.db.get(jobId));expect(j?.phase).toBe("done");expect(j?.runnerState).toBe("idle");expect(await t.run(ctx=>ctx.db.get(id))).toBeNull();
 await t.mutation(ref("deletionExecutor:tick"),{jobId,epoch:1});expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);
});
test("pause invalidates scheduled work, authenticated resume continues",async()=>{
 const {t,jobId}=await setup();await expect(t.mutation(ref("permanentDeletion:pause"),{jobId,adminSecret:"bad"})).rejects.toThrow("Unauthorized");await control(t,"pause",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("keys");await control(t,"resume",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("ready");
});
test("gate reclosure allows pre-destructive cancellation cleanup",async()=>{
 const {t,id,jobId}=await setup();gate.closed=true;await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");await expect(control(t,"retry",jobId)).rejects.toThrow("Evidence blocked");await control(t,"cancel",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("cancelled");expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBeUndefined();
});
test("budget auto-cancels inventory but never unlocks destructive work",async()=>{
 const {t,jobId}=await setup();await t.run(ctx=>ctx.db.patch(jobId,{runnerSteps:10000}));await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("cancelled");
 const b=await setup();await drain(b.t);const j=await b.t.run(ctx=>ctx.db.get(b.jobId));await b.t.mutation(ref("deletionExecutor:execute"),{jobId:b.jobId,fingerprint:j!.fingerprint});await b.t.run(ctx=>ctx.db.patch(b.jobId,{runnerDeadlineAt:0}));await drain(b.t);expect((await b.t.run(ctx=>ctx.db.get(b.jobId)))?.runnerState).toBe("paused");expect((await b.t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe(b.jobId);await expect(control(b.t,"cancel",b.jobId)).rejects.toThrow("cannot be cancelled");await control(b.t,"retry",b.jobId);await drain(b.t);expect((await b.t.run(ctx=>ctx.db.get(b.jobId)))?.phase).toBe("done");
});
test("post-destructive blocked verification rechecks all evidence; no arbitrary reset",async()=>{
 const {t,id,jobId}=await setup();await drain(t);const j=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(ref("deletionExecutor:execute"),{jobId,fingerprint:j!.fingerprint});
 await t.mutation(ref("deletionExecutor:step"),{jobId});await t.mutation(ref("deletionExecutor:step"),{jobId});
 const rogue=await t.run(ctx=>ctx.db.insert("settings",{key:"rogue",value:id}));await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("blocked");await control(t,"pause",jobId);await expect(control(t,"retry",jobId)).rejects.toThrow("Evidence blocked");
 await control(t,"reconcile",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("blocked");
 // Synthetic independently authorized repair. Controller itself has no arbitrary data repair API.
 await t.run(ctx=>ctx.db.delete(rogue));await control(t,"reconcile",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");
});
test("manifest mutation error rolls back entire page; reconcile cannot bless tampering",async()=>{
 const {t,id,jobId}=await setup();await drain(t);const j=await t.run(ctx=>ctx.db.get(jobId));await t.mutation(ref("deletionExecutor:execute"),{jobId,fingerprint:j!.fingerprint});await t.run(ctx=>ctx.db.patch(id,{name:"tampered"}));await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.applied).toBe(0);expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");await control(t,"reconcile",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");await t.run(ctx=>ctx.db.patch(id,{name:"Synthetic"}));await control(t,"reconcile",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");
});

test("schema drift blocks cancellation cleanup and revalidation until compatible schema restored",async()=>{
 const {t,id,jobId}=await setup();await control(t,"cancel",jobId);
 const {v}=await import("convex/values");const fields=schema.tables.settings.validator.fields as unknown as Record<string,unknown>;fields.drift=v.optional(v.string());
 try {await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");await expect(control(t,"reconcile",jobId)).rejects.toThrow("Schema changed");expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe(jobId);}finally{delete fields.drift;}
 await control(t,"reconcile",jobId);await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("cancelled");expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});
test("12600 owned rows complete automatically across bounded scheduled slices",async()=>{
 const {t,id,jobId}=await setup();await control(t,"pause",jobId);
 for(let b=0;b<126;b++)await t.run(async ctx=>{for(let n=0;n<100;n++)await ctx.db.insert("applicantSessions",{registrationId:id,sessionHash:b+"-"+n,expiresAt:99,createdAt:1});});
 await control(t,"resume",jobId);await drain(t);const j=await t.run(ctx=>ctx.db.get(jobId));expect(j?.phase).toBe("ready");expect(j!.runnerSteps).toBeGreaterThan(394);
 await t.mutation(ref("deletionExecutor:execute"),{jobId,fingerprint:j!.fingerprint});await drain(t);expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");expect(await t.run(ctx=>ctx.db.query("applicantSessions").first())).toBeNull();
},120000);

test("transient page failure retries boundedly with consumed epoch, unknown failure never auto-retries",async()=>{
 const {tick}=await import("./deletionExecutor");
 type Harness={_handler:(ctx:unknown,args:unknown)=>Promise<unknown>};
 const handler=(tick as unknown as Harness)._handler;
 const job={_id:"job",phase:"photos",runnerState:"running",runnerEpoch:1,runnerSteps:0,runnerDeadlineAt:Date.now()+60000,retryCount:0};
 const schedule=vi.fn();const ctx={db:{get:vi.fn(async()=>job),query:()=>({withIndex:()=>({unique:async()=>({activeJobId:"job"})})}),patch:vi.fn(async(_id:unknown,patch:object)=>Object.assign(job,patch))},runMutation:vi.fn(async()=>{throw new Error("Service temporarily unavailable");}),scheduler:{runAfter:schedule}};
 for(let i=0;i<4;i++)await handler(ctx,{jobId:"job",epoch:job.runnerEpoch});expect(job.runnerState).toBe("paused");expect(schedule).toHaveBeenCalledTimes(3);expect(job.runnerSteps).toBe(4);
 await handler(ctx,{jobId:"job",epoch:1});expect(job.runnerSteps).toBe(4);
});

test.each([false,true])("verified completion cleanup survives gate reclosure with reconciliation=%s",async(reconcile)=>{
 const {t,id,jobId}=await setup();await drain(t);
 const ready=await t.run(ctx=>ctx.db.get(jobId));
 await t.mutation(ref("deletionExecutor:execute"),{jobId,fingerprint:ready!.fingerprint});
 await control(t,"pause",jobId);await drain(t);
 for(let n=0;n<200;n++){
  if((await t.run(ctx=>ctx.db.get(jobId)))?.phase==="cleanup")break;
  await t.mutation(ref("deletionExecutor:step"),{jobId});
 }
 expect(await t.run(ctx=>ctx.db.get(jobId))).toMatchObject({phase:"cleanup",cleanupTarget:"done"});
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);
 expect(await t.run(ctx=>ctx.db.get(id))).toBeNull();
 gate.closed=true;
 if(reconcile){
  const {v}=await import("convex/values");
  const fields=schema.tables.settings.validator.fields as unknown as Record<string,unknown>;fields.drift=v.optional(v.string());
  try{
   await control(t,"resume",jobId);await drain(t);
   expect((await t.run(ctx=>ctx.db.get(jobId)))?.runnerState).toBe("blocked");
   await expect(control(t,"reconcile",jobId)).rejects.toThrow("Schema changed");
   expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe(jobId);
  }finally{delete fields.drift;}
  await control(t,"reconcile",jobId);
 }else await control(t,"resume",jobId);
 await drain(t);
 expect((await t.run(ctx=>ctx.db.get(jobId)))?.phase).toBe("done");
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").collect())).toHaveLength(1);
 expect(await t.run(ctx=>ctx.db.query("deletionKeys").collect())).toHaveLength(0);
 expect(await t.run(ctx=>ctx.db.query("deletionManifest").collect())).toHaveLength(0);
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBeUndefined();
});

test("gate reclosure blocks destructive execution and reconciliation before verified completion",async()=>{
 const {t,id,jobId}=await setup();await drain(t);
 const ready=await t.run(ctx=>ctx.db.get(jobId));
 await t.mutation(ref("deletionExecutor:execute"),{jobId,fingerprint:ready!.fingerprint});
 gate.closed=true;await drain(t);
 expect(await t.run(ctx=>ctx.db.get(jobId))).toMatchObject({phase:"execute",runnerState:"blocked",applied:0});
 await expect(control(t,"reconcile",jobId)).rejects.toThrow("release blocked");
 expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
 expect(await t.run(ctx=>ctx.db.query("deletedApplicants").first())).toBeNull();
 expect((await t.run(ctx=>ctx.db.query("deletionMaintenance").first()))?.activeJobId).toBe(jobId);
});
