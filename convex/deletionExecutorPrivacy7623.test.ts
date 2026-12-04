import { beforeEach, afterEach } from "vitest";
// Manual page fixtures hold scheduled ticks; scheduler behavior has its own drained suite.
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
import {vi,test,expect} from "vitest";
vi.mock("./permanentDeletionReleaseGate",()=>({permanentDeletionReleaseBlockers:()=>[]}));
import {convexTest} from "convex-test";
import {makeFunctionReference} from "convex/server";
import schema from "./schema";
import {modules} from "./test.setup";
import type {Id} from "./_generated/dataModel";
const fn=(name:string)=>makeFunctionReference<"mutation">("deletionExecutor:"+name);
for(const cancel of [false,true]) test("technical staging keys erased on terminal path cancel="+cancel,async()=>{
 const t=convexTest(schema,modules);
 const id=await t.run(async ctx=>{await ctx.db.insert("settings",{key:"publicApplicantNumberHighWaterMark",value:"77"});return ctx.db.insert("registrations",{name:"Synthetic",email:"personal-7623@example.invalid",phone:"555",age:30,gender:"male",maritalStatus:"single",education:"bachelor",job:"test",status:"pending",createdAt:1,publicApplicantNumber:77});});
 const jobId=await t.mutation(fn("begin"),{id,confirmation:"DELETE 77"}) as Id<"deletionJobs">;
 if(cancel) await t.mutation(fn("cancel"),{jobId});
 else {
  for(let n=0;n<1000;n++){if(await t.mutation(fn("step"),{jobId})==="ready")break;}
  const job=await t.run(ctx=>ctx.db.get(jobId));
  await t.mutation(fn("execute"),{jobId,fingerprint:job!.fingerprint});
 }
 for(let n=0;n<1000;n++) {const job=await t.run(ctx=>ctx.db.get(jobId));if(["done","cancelled"].includes(job!.phase))break;await t.mutation(fn("step"),{jobId});}
 const keys=await t.run(ctx=>ctx.db.query("deletionKeys").collect());
 expect(keys).toEqual([]);
 expect(await t.run(ctx=>ctx.db.query("deletionManifest").collect())).toEqual([]);
 expect(JSON.stringify(await t.run(ctx=>ctx.db.query("deletionJobs").collect()))).not.toContain("personal-7623@example.invalid");
});
