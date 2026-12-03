import { makeFunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
vi.mock("./permanentDeletionReleaseGate", () => ({ permanentDeletionReleaseBlockers: () => [] }));
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import type { Id } from "./_generated/dataModel";
const executor = { begin: makeFunctionReference<"mutation", {id:Id<"registrations">;confirmation:string}, Id<"deletionJobs">>("deletionExecutor:begin"), step: makeFunctionReference<"mutation", {jobId:Id<"deletionJobs">}, string>("deletionExecutor:step"), execute: makeFunctionReference<"mutation", {jobId:Id<"deletionJobs">;fingerprint:string}>("deletionExecutor:execute") };
const adminSecret = "synthetic";
const signupCapabilityHash = "a".repeat(64);
const bytes = new Uint8Array([255,216,255,1]).buffer;
beforeEach(() => { vi.useFakeTimers(); vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllEnvs(); });
async function fixture() {
 const t = convexTest(schema, modules);
 const id = await t.run(async ctx => {
  await ctx.db.insert("settings", {key:"publicApplicantNumberHighWaterMark",value:"77"});
  return ctx.db.insert("registrations", {name:"Synthetic",email:"test@example.invalid",phone:"555",age:30,gender:"male",maritalStatus:"single",education:"test",job:"test",status:"pending",createdAt:1,publicApplicantNumber:77,profileAccessToken:"profile"});
 });
 return {t,id};
}
async function drive(t: ReturnType<typeof convexTest>, jobId: Id<"deletionJobs">, wanted:string) {
 for(let i=0;i<1500;i++) {const phase=await t.mutation(executor.step,{jobId});if(phase===wanted)return;if(phase==="blocked")throw Error(JSON.stringify(await t.run(ctx=>ctx.db.get(jobId))));}
 throw Error("driver exhausted");
}
test("supported server-only upload works before and after erasure and success leaves no eternal blocker", async () => {
 const {t,id}=await fixture();
 const first=await t.action(api.photoUploads.store,{adminSecret,profileToken:"profile",bytes,contentType:"image/jpeg"});
 expect(await t.run(ctx=>ctx.db.query("outboundExecutions").collect())).toEqual([]);
 expect(await t.run(ctx=>ctx.db.query("photoUploads").first())).toMatchObject({registrationId:id,storageId:first});
 const jobId=await t.mutation(executor.begin,{id,confirmation:"DELETE 77"});
 await drive(t,jobId,"ready");const job=await t.run(ctx=>ctx.db.get(jobId));
 await t.mutation(executor.execute,{jobId,fingerprint:job!.fingerprint});await drive(t,jobId,"done");
 const second=await t.action(api.photoUploads.store,{adminSecret,signupCapabilityHash,bytes,contentType:"image/jpeg"});
 expect(await t.run(ctx=>ctx.db.query("photoUploads").first())).toMatchObject({signupCapabilityHash,storageId:second});
 expect(await t.run(ctx=>ctx.db.query("outboundExecutions").collect())).toEqual([]);
 await expect(t.action(api.photoUploads.store,{adminSecret,profileToken:"profile",bytes,contentType:"image/jpeg"})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.registrations.generateImageUploadUrl,{adminSecret})).rejects.toThrow("Direct upload URLs retired");
});
test("pending owned store blocks erasure; finish is owner-bound and cannot resurrect missing identity",async()=>{
 const {t,id}=await fixture();
 const prep=await t.mutation(internal.photoUploads.prepareStore,{profileToken:"profile"});
 const storageId=await t.run(ctx=>ctx.storage.store(new Blob([bytes],{type:"image/jpeg"})));
 await expect(t.mutation(internal.photoUploads.finishStore,{attemptId:prep.attemptId,storageId,signupCapabilityHash})).rejects.toThrow("Upload owner changed");
 const jobId=await t.mutation(executor.begin,{id,confirmation:"DELETE 77"});
 await expect(drive(t,jobId,"ready")).rejects.toThrow("reconciliation");
 expect(await t.run(ctx=>ctx.db.get(id))).not.toBeNull();
 expect(await t.run(ctx=>ctx.db.get(prep.attemptId))).not.toBeNull();
});
test("signup reservation binds exact hash and ambiguous store has no expiration/release",async()=>{
 const {t}=await fixture();
 const prep=await t.mutation(internal.photoUploads.prepareStore,{signupCapabilityHash});
 const storageId=await t.run(ctx=>ctx.storage.store(new Blob([bytes],{type:"image/jpeg"})));
 await expect(t.mutation(internal.photoUploads.finishStore,{attemptId:prep.attemptId,storageId,signupCapabilityHash:"b".repeat(64)})).rejects.toThrow("Upload owner changed");
 expect(await t.run(ctx=>ctx.db.get(prep.attemptId))).not.toBeNull();
 await t.mutation(internal.photoUploads.finishStore,{attemptId:prep.attemptId,storageId,signupCapabilityHash});
 expect(await t.run(ctx=>ctx.db.get(prep.attemptId))).toBeNull();
 await expect(t.mutation(internal.photoUploads.finishStore,{attemptId:prep.attemptId,storageId,signupCapabilityHash})).rejects.toThrow();
});
