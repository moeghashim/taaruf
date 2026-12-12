import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const adminSecret = "selected-synthetic";
beforeEach(() => vi.stubEnv("ATTENDANCE_ADMIN_SECRET", adminSecret));
async function fixture(gender: "male" | "female" = "male") {
 const t = convexTest(schema, modules);
 const ids = await t.run(async ctx => {
  const data = {name:"Viewer",email:"viewer@example.invalid",age:30,gender,maritalStatus:"single",education:"College",job:"Job",phone:"123",status:"approved" as const,createdAt:1,paymentStatus:"paid" as const,profileCompletionStatus:"completed" as const};
  const viewer = await ctx.db.insert("registrations", data);
  const other = await ctx.db.insert("registrations", {...data,email:"other@example.invalid"});
  for (const [registrationId,sessionHash] of [[viewer,"viewer"],[other,"other"]] as const) await ctx.db.insert("applicantSessions",{registrationId,sessionHash,createdAt:Date.now(),expiresAt:Date.now()+3600000});
  return {viewer,other};
 });
 const {eventId} = await t.mutation(api.events.create,{adminSecret,title:"Hidden Gala",eventCode:"hidden-secret-code",eventMonth:"2027-01",location:"Secret venue",startsAt:Date.now()+86400000,endsAt:Date.now()+90000000,status:"scheduled",visibility:"selected",selectedApplicantIds:[ids.viewer],adminNotes:"Never disclose"});
 return {t,...ids,eventId};
}

test("server banner filters eligibility, audience, windows and all existing enrollment statuses",async()=>{
 const {t,eventId,viewer}=await fixture();
 const read=()=>t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"});
 expect((await read()).bannerCandidates.map(e=>e._id)).toEqual([eventId]);
 expect((await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"other"})).bannerCandidates).toEqual([]);
 for(const patch of [{startsAt:Date.now()-1},{status:"cancelled" as const},{registrationOpensAt:Date.now()+99999},{registrationClosesAt:Date.now()-1}]) {
  const before=await t.run(ctx=>ctx.db.get(eventId)); await t.run(ctx=>ctx.db.patch(eventId,patch));
  expect((await read()).bannerCandidates).toEqual([]);
  await t.run(ctx=>ctx.db.patch(eventId,{startsAt:before!.startsAt,status:before!.status,registrationOpensAt:undefined,registrationClosesAt:undefined}));
 }
 for(const patch of [{status:"rejected" as const},{backgroundCheck:"failed"},{profileCompletionStatus:"in_progress" as const},{archivedAt:1}]) {
  await t.run(ctx=>ctx.db.patch(viewer,patch)); expect((await read()).bannerCandidates).toEqual([]);
  await t.run(ctx=>ctx.db.patch(viewer,{status:"approved",backgroundCheck:undefined,profileCompletionStatus:"completed",archivedAt:undefined}));
 }
 await t.mutation(api.events.update,{adminSecret,eventId,visibility:"default"});
 expect((await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"other"})).bannerCandidates).toHaveLength(1);
 const joined=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 for(const registrationStatus of ["pending","approved","waitlisted","withdrawn","rejected"] as const) {
  await t.run(ctx=>ctx.db.patch(joined.eventRegistrationId,{registrationStatus})); expect((await read()).bannerCandidates).toEqual([]);
 }
});

test("confirmation is access-only, rejects stale concurrent review and queues zero email jobs",async()=>{
 const {t,eventId,viewer,other}=await fixture();
 const before=await t.run(async ctx=>({enrollments:await ctx.db.query("eventRegistrations").collect(),emails:await ctx.db.query("eventRegistrationEmails").collect(),receipts:await ctx.db.query("receiptDeliveries").collect(),jobs:await ctx.db.system.query("_scheduled_functions").collect()}));
 const args={adminSecret,eventId,visibility:"selected" as const,selectedApplicantIds:[viewer,other],expectedVisibility:"selected" as const,expectedSelectedApplicantIds:[viewer]};
 await expect(t.mutation(api.events.confirmAudience,{...args,adminSecret:"bad"})).rejects.toThrow("Unauthorized");
 await t.mutation(api.events.confirmAudience,args);
 expect((await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"other"})).bannerCandidates).toHaveLength(1);
 await expect(t.mutation(api.events.confirmAudience,{...args,selectedApplicantIds:[]})).rejects.toThrow("Audience changed");
 const after=await t.run(async ctx=>({enrollments:await ctx.db.query("eventRegistrations").collect(),emails:await ctx.db.query("eventRegistrationEmails").collect(),receipts:await ctx.db.query("receiptDeliveries").collect(),jobs:await ctx.db.system.query("_scheduled_functions").collect()}));
 expect(after).toEqual(before);expect(after.jobs).toEqual([]);
 expect((await t.query(api.events.getDetail,{adminSecret,eventId})).selectedApplicantIds).toEqual([viewer,other]);
});
