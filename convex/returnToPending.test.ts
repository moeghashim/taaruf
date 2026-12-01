import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { GRACE_MS } from "./profileRejectionNotice";
const secret = "synthetic-pending-admin";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1800000000000); vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret); vi.stubEnv("PROFILE_REJECTION_NOTICE_APPROVED", "true"); vi.stubEnv("PROFILE_REJECTION_NOTICE_RESEND_API_KEY", "synthetic"); vi.stubEnv("APPROVAL_WELCOME_NOTICE_APPROVED", "true"); vi.stubEnv("APPROVAL_WELCOME_NOTICE_DELIVERY", "live"); vi.stubEnv("CONVEX_CLOUD_URL", "https://clever-meerkat-940.eu-west-1.convex.cloud"); vi.stubEnv("RESEND_API_KEY", "synthetic"); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
async function setup() {
 const t = convexTest(schema, modules);
 const id = await t.run(ctx => ctx.db.insert("registrations", { name: "Synthetic", email: "pending@example.invalid", age: 30, gender: "male", maritalStatus: "single", education: "Test", job: "Test", phone: "000", status: "pending", publicApplicantNumber: 9999, adminNotes: "Preserve history", createdAt: 1 }));
 await t.mutation(internal.profileRejectionNotice.activate, {}); await t.mutation(internal.approvalWelcomeNotice.activate, {});
 const update = (status: "approved" | "rejected" | "pending") => t.mutation(api.registrations.updateStatus, { id, status, adminSecret: secret });
 const back = () => t.mutation(api.registrations.revokeApproval, { id, adminSecret: secret });
 return {t,id,update,back};
}
test("rejected -> pending cancels unsent rejection during grace without approving or welcoming; idempotent audit", async () => {
 const {t,id,update,back} = await setup(); await update("rejected");
 const before = await t.run(ctx=>ctx.db.get(id));
 await Promise.all([back(), back()]); await update("pending");
 expect(await t.run(ctx=>ctx.db.get(id))).toEqual({...before,status:"pending"});
 const p=await t.run(ctx=>ctx.db.get(id)); expect(p).toMatchObject({status:"pending",publicApplicantNumber:9999,adminNotes:"Preserve history"});
 expect(await t.run(ctx=>ctx.db.query("approvalWelcomeNotices").collect())).toEqual([]);
 expect(await t.run(ctx=>ctx.db.query("profileRejectionNotices").collect())).toMatchObject([{state:"cancelled",attempts:0}]);
 expect(await t.run(ctx=>ctx.db.query("adminApplicationStatusAudits").collect())).toMatchObject([{previousStatus:"rejected",status:"pending",actor:"authenticated_shared_admin"}]);
 expect(await t.run(ctx=>ctx.db.query("adminApplicationStatusAudits").collect())).toHaveLength(1);
 vi.setSystemTime(Date.now()+GRACE_MS);expect(await t.mutation(internal.profileRejectionNotice.claim,{})).toBeNull();expect(await t.mutation(internal.approvalWelcomeNotice.claim,{})).toBeNull();
});
test("legitimate approval still works and legacy revoke cancels pending welcome", async()=>{
 const {t,update,back}=await setup();await update("approved");expect(await t.run(ctx=>ctx.db.query("approvalWelcomeNotices").collect())).toMatchObject([{state:"pending"}]);await back();expect(await t.run(ctx=>ctx.db.query("approvalWelcomeNotices").collect())).toMatchObject([{state:"cancelled"}]);
});
test.each(["archivedAt","securityRetiredAt"] as const)("rejects %s even on pending retries",async field=>{
 const {t,id,back}=await setup();await t.run(ctx=>ctx.db.patch(id,{[field]:0}));await expect(back()).rejects.toThrow();expect(await t.run(ctx=>ctx.db.query("adminApplicationStatusAudits").collect())).toEqual([]);
});
test("both entry points require admin authentication",async()=>{
 const {t,id}=await setup();await expect(t.mutation(api.registrations.revokeApproval,{id})).rejects.toThrow("Unauthorized");await expect(t.mutation(api.registrations.updateStatus,{id,status:"pending",adminSecret:"wrong"})).rejects.toThrow("Unauthorized");
});
test("claimed rejection reversal holds reconciliation; late acceptance preserved and never recalled",async()=>{
 const {t,id,update,back}=await setup();await update("rejected");vi.setSystemTime(Date.now()+GRACE_MS);const claim=await t.mutation(internal.profileRejectionNotice.claim,{});expect(claim).not.toBeNull();await back();expect(await t.run(ctx=>ctx.db.get(claim!.id))).toMatchObject({state:"needs_reconciliation",attempts:1});await t.mutation(internal.profileRejectionNotice.finish,{id:claim!.id,attempt:claim!.attempt,providerId:"synthetic-receipt"});expect(await t.run(ctx=>ctx.db.get(claim!.id))).toMatchObject({state:"accepted",providerId:"synthetic-receipt"});expect((await t.run(ctx=>ctx.db.get(id)))?.status).toBe("pending");expect(await t.mutation(internal.profileRejectionNotice.claim,{})).toBeNull();
});
test("accepted rejection receipt remains byte-for-byte unchanged on reversal",async()=>{
 const {t,update,back}=await setup();await update("rejected");vi.setSystemTime(Date.now()+GRACE_MS);const claim=await t.mutation(internal.profileRejectionNotice.claim,{});await t.mutation(internal.profileRejectionNotice.finish,{id:claim!.id,attempt:claim!.attempt,providerId:"synthetic-sent"});const before=await t.run(ctx=>ctx.db.get(claim!.id));await back();expect(await t.run(ctx=>ctx.db.get(claim!.id))).toEqual(before);
});
test("return through compatibility status path and later reject begins a fresh grace period",async()=>{
 const {t,update}=await setup();await update("rejected");await update("pending");vi.setSystemTime(Date.now()+GRACE_MS);await update("rejected");expect(await t.mutation(internal.profileRejectionNotice.claim,{})).toBeNull();vi.setSystemTime(Date.now()+GRACE_MS);expect(await t.mutation(internal.profileRejectionNotice.claim,{})).not.toBeNull();
});
