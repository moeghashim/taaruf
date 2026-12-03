import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
import { findEligibleInterestSubmissionEvent } from "./eventRules";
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
for(const gender of ["male","female"] as const) test("live selected audience and safe DTO: "+gender,async()=>{
 const {t,eventId,viewer}=await fixture(gender);
 expect(await t.query(api.events.getPublicActive,{})).toEqual([]);
 for(const sessionHash of [undefined,"invalid","other"]) expect(await t.mutation(api.events.getPublicByCodeFresh,{eventCode:"hidden-secret-code",sessionHash})).toBeNull();
 const visible=await t.mutation(api.events.getPublicByCodeFresh,{eventCode:"hidden-secret-code",sessionHash:"viewer"});
 expect(visible?.visibility).toBe("selected");
 const portal=await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"});
 expect(portal.upcoming).toHaveLength(1);
 for(const payload of [visible,portal]) for(const forbidden of ["selectedApplicantIds","adminNotes","Never disclose"]) expect(JSON.stringify(payload)).not.toContain(forbidden);
 await expect(t.mutation(api.events.registerForEvent,{sessionHash:"other",eventId})).rejects.toThrow("Event not found");
 const joined=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 expect(JSON.stringify(joined)).not.toContain("selectedApplicantIds");
 const before=await t.run(ctx=>ctx.db.get(joined.eventRegistrationId));
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
 expect(await t.run(ctx=>ctx.db.get(joined.eventRegistrationId))).toEqual(before);
 const hidden=await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"});
 expect(hidden.upcoming).toEqual([]); expect(hidden.history[0]).toMatchObject({event:null,eventReference:"Event #1",canWithdraw:true});
 for(const text of ["Hidden Gala","Secret venue","hidden-secret-code"]) expect(JSON.stringify(hidden)).not.toContain(text);
 await expect(t.mutation(api.events.confirmParticipation,{sessionHash:"viewer",eventRegistrationId:joined.eventRegistrationId})).rejects.toThrow("Event not found");
 expect((await t.query(api.events.getAll,{adminSecret}))[0].selectedApplicantIds).toEqual([]);
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[viewer]});
 expect((await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"})).upcoming).toHaveLength(1);
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
 await t.mutation(api.events.withdrawParticipation,{sessionHash:"viewer",eventRegistrationId:joined.eventRegistrationId});
 expect((await t.run(ctx=>ctx.db.get(joined.eventRegistrationId)))?.registrationStatus).toBe("withdrawn");
});
test("claim-removal-validation and retry never revive title snapshot",async()=>{
 const {t,eventId,viewer}=await fixture();
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 const claim=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"lease"});
 expect(claim.eventTitle).toBe("Hidden Gala");
 const notification=await t.mutation(api.events.claimEventRegistrationEmailV2,{ token: "test-attempt", adminSecret,eventRegistrationId,kind:"reminder"});
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
 const safe=await t.mutation(api.events.validateRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,key:claim.key!,token:"lease"});
 expect(safe).toMatchObject({referenceOnly:true,eventReference:"Event #1"}); expect(safe.eventTitle).toBeUndefined();
 await expect(t.mutation(api.events.validateEventRegistrationEmailV2,{adminSecret,emailId:notification.emailId!,token:notification.attemptToken!})).rejects.toThrow("Event not found");
 await expect(t.mutation(api.events.claimEventRegistrationEmailV2,{ token: "test-attempt", adminSecret,eventRegistrationId,kind:"reminder"})).rejects.toThrow("Event not found");
 await t.mutation(api.events.recordRegistrationReceivedEmailFailureV2,{adminSecret,eventRegistrationId,key:claim.key!,token:"lease",error:"retry"});
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[viewer]});
 const retry=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"retry"});
 expect(retry.eventTitle).toBeUndefined(); expect(retry.referenceOnly).toBe(true);expect(retry.key).toBe(claim.key);
});
test("default and legacy public behavior; IDs never grant permission; invalid audience rejected",async()=>{
 const {t,eventId,viewer}=await fixture();
 await expect(t.mutation(api.events.update,{adminSecret:"wrong",eventId,selectedApplicantIds:[]})).rejects.toThrow("Unauthorized");
 await expect(t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[viewer,viewer]})).rejects.toThrow("unique");
 await expect(t.mutation(api.events.registerForEvent,{sessionHash:"other",eventId,registrationId:viewer} as never)).rejects.toThrow();
 await t.mutation(api.events.update,{adminSecret,eventId,visibility:"default"});
 expect((await t.query(api.events.getPublicActive,{}))).toHaveLength(1);
 await t.run(ctx=>ctx.db.patch(eventId,{visibility:undefined}));
 expect((await t.mutation(api.events.getPublicByCodeFresh,{eventCode:"hidden-secret-code"}))?.visibility).toBe("default");
});
test("expired, revoked, archived identity and public checkout fail closed",async()=>{
 const {t,eventId,viewer}=await fixture();
 await expect(t.mutation(api.registrations.create,{adminSecret,name:"New",email:"new@example.invalid",age:30,gender:"male",maritalStatus:"single",education:"College",job:"Job",phone:"123",eventCode:"hidden-secret-code"})).rejects.toThrow("Event not found");
 const session=await t.run(ctx=>ctx.db.query("applicantSessions").withIndex("by_sessionHash",q=>q.eq("sessionHash","viewer")).unique());
 for(const patch of [{expiresAt:0},{expiresAt:Date.now()+3600000,revokedAt:1}]) {
  await t.run(ctx=>ctx.db.patch(session!._id,patch));
  expect(await t.mutation(api.events.getPublicByCodeFresh,{eventCode:"hidden-secret-code",sessionHash:"viewer"})).toBeNull();
 }
 await t.run(async ctx=>{await ctx.db.patch(session!._id,{revokedAt:undefined});await ctx.db.patch(viewer,{archivedAt:1});});
 expect(await t.mutation(api.events.getPublicByCodeFresh,{eventCode:"hidden-secret-code",sessionHash:"viewer"})).toBeNull();
 await expect(t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId})).rejects.toThrow();
});
test("interest authorization removed despite approved confirmed attendance; audience save never promotes waitlist",async()=>{
 const {t,eventId,viewer}=await fixture();
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 await t.run(async ctx=>{await ctx.db.patch(eventId,{interestSubmissionsEnabled:true});await ctx.db.patch(eventRegistrationId,{registrationStatus:"approved",attendanceStatus:"attended"});});
 expect(await t.run(ctx=>findEligibleInterestSubmissionEvent(ctx,viewer))).not.toBeNull();
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
 expect(await t.run(ctx=>findEligibleInterestSubmissionEvent(ctx,viewer))).toBeNull();
 await t.run(ctx=>ctx.db.patch(eventRegistrationId,{registrationStatus:"waitlisted",attendanceStatus:"not_checked_in"}));
 const before=await t.run(ctx=>ctx.db.get(eventRegistrationId));
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[viewer]});
 expect(await t.run(ctx=>ctx.db.get(eventRegistrationId))).toEqual(before);
});
test("legacy snapshot stays admin-auditable while removed retry is reference-only",async()=>{
 const {t,eventId}=await fixture();
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 const first=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"first"});
 await t.mutation(api.events.recordRegistrationReceivedEmailFailureV2,{adminSecret,eventRegistrationId,key:first.key!,token:"first",error:"retry"});
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
 const retry=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"retry"});
 expect(retry.eventTitle).toBeUndefined();expect(retry.eventReference).toBe("Event #1");
 expect((await t.run(ctx=>ctx.db.query("receiptDeliveries").first()))?.eventTitle).toBe("Hidden Gala");
 const payload=await t.mutation(api.events.validateRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,key:retry.key!,token:"retry"});
 expect(JSON.stringify(payload)).not.toContain("Hidden Gala");
 expect((await t.run(ctx=>ctx.db.query("receiptDeliveries").first()))?.eventTitle).toBe("Hidden Gala");
});
test("event references are permanent independent counters, never codes or applicant numbers",async()=>{
 const {t,eventId,viewer}=await fixture();
 await t.run(ctx=>ctx.db.patch(viewer,{publicApplicantNumber:7751}));
 await t.mutation(api.events.deleteEvent,{adminSecret,eventId});
 const next=await t.mutation(api.events.create,{adminSecret,title:"Next",eventCode:"private-token-looking-code",eventMonth:"2027-01",location:"Venue",startsAt:Date.now()+100000,endsAt:Date.now()+200000,status:"scheduled",visibility:"selected",selectedApplicantIds:[viewer]});
 const joined=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId:next.eventId});
 await t.mutation(api.events.update,{adminSecret,eventId:next.eventId,selectedApplicantIds:[]});
 const claim=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId:joined.eventRegistrationId,token:"lease"});
 expect(claim.eventReference).toBe("Event #2");expect(claim.eventTitle).toBeUndefined();
 expect(await t.mutation(api.events.getPublicByCodeFresh,{eventCode:claim.eventReference!})).toBeNull();
});

for (const initial of ["selected", "default"] as const) test("armed sensitive receipt excludes revocation including " + initial, async () => {
 const {t,eventId,viewer}=await fixture();
 if(initial === "default") await t.mutation(api.events.update,{adminSecret,eventId,visibility:"default"});
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 const claim=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"sending"});
 const args={adminSecret,eventRegistrationId,key:claim.key!,token:"sending"};
 await t.mutation(api.events.validateRegistrationReceivedEmailV2,args);
 const before=await t.run(ctx=>ctx.db.get(eventRegistrationId));
 await expect(t.mutation(api.events.update,{adminSecret,eventId,visibility:"selected",selectedApplicantIds:[]})).rejects.toThrow("unresolved sensitive email");
 expect(await t.run(ctx=>ctx.db.get(eventRegistrationId))).toEqual(before);
 // Expiry neither releases the exclusion nor permits another sender.
 await t.run(async ctx=>{const d=await ctx.db.query("receiptDeliveries").withIndex("by_key",q=>q.eq("key",claim.key!)).unique();await ctx.db.patch(d!._id,{leaseUntil:0});});
 expect((await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"other"})).claimed).toBe(false);
 await t.mutation(api.events.recordRegistrationReceivedEmailFailureV2,{...args,error:"timeout",uncertain:true});
 await expect(t.mutation(api.events.update,{adminSecret,eventId,visibility:"selected",selectedApplicantIds:[]})).rejects.toThrow("unresolved sensitive email");
 await expect(t.mutation(api.events.reconcileSensitiveEventSend,{adminSecret,key:claim.key!,token:"sending",outcome:"not_accepted",senderTerminated:false,evidence:"timeout"})).rejects.toThrow("terminated sender");
 await t.mutation(api.events.reconcileSensitiveEventSend,{adminSecret,key:claim.key!,token:"sending",outcome:"not_accepted",senderTerminated:true,evidence:"Synthetic provider rejection and terminated worker"});
 await t.mutation(api.events.update,{adminSecret,eventId,visibility:"selected",selectedApplicantIds:[]});
 const retry=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"safe"});
 const safe=await t.mutation(api.events.validateRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,key:retry.key!,token:"safe"});
 expect(safe.referenceOnly).toBe(true);expect(safe.eventTitle).toBeUndefined();
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[viewer]});
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
});
for(const outcome of ["success","known-unsent","accepted-reconciliation"] as const) test("sensitive completion releases exclusion: "+outcome,async()=>{
 const {t,eventId}=await fixture();
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 const claim=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"one"});
 const args={adminSecret,eventRegistrationId,key:claim.key!,token:"one"};
 await t.mutation(api.events.validateRegistrationReceivedEmailV2,args);
 if(outcome==="accepted-reconciliation") await t.mutation(api.events.reconcileSensitiveEventSend,{adminSecret,key:claim.key!,token:"one",outcome:"accepted",senderTerminated:true,evidence:"Synthetic provider acceptance, sender stopped"});
 else await t.mutation(api.events.recordRegistrationReceivedEmailFailureV2,{...args,error:outcome==="known-unsent"?"local pre-provider failure":undefined});
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
 const retry=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"two"});
 expect(retry.claimed).toBe(outcome==="known-unsent");
});
test("notification attempts are fenced and block removal until settled",async()=>{
 const {t,eventId}=await fixture();
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 const claim=await t.mutation(api.events.claimEventRegistrationEmailV2,{adminSecret,eventRegistrationId,kind:"reminder",token:"one"});
 const args={adminSecret,emailId:claim.emailId!,token:"one"};
 await t.mutation(api.events.validateEventRegistrationEmailV2,args);
 await expect(t.mutation(api.events.validateEventRegistrationEmailV2,args)).rejects.toThrow("unresolved");
 await t.mutation(api.events.recordEventRegistrationEmailSuccessV2,{...args,token:"stale"});
 await expect(t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]})).rejects.toThrow("unresolved sensitive email");
 await t.mutation(api.events.recordEventRegistrationEmailFailureV2,{...args,error:"timeout",uncertain:true});
 await expect(t.mutation(api.events.claimEventRegistrationEmailV2,{adminSecret,eventRegistrationId,kind:"reminder",force:true,token:"two"})).rejects.toThrow("unresolved");
 await t.mutation(api.events.recordEventRegistrationEmailSuccessV2,args);
 await t.mutation(api.events.update,{adminSecret,eventId,selectedApplicantIds:[]});
});

test("final named payload uses current name/title, not historical audit",async()=>{
 const {t,eventId,viewer}=await fixture();
 const {eventRegistrationId}=await t.mutation(api.events.registerForEvent,{sessionHash:"viewer",eventId});
 const claim=await t.mutation(api.events.claimRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,token:"fresh"});
 await t.run(async ctx=>{await ctx.db.patch(eventId,{title:"Current title"});await ctx.db.patch(viewer,{name:"Current name"});});
 const payload=await t.mutation(api.events.validateRegistrationReceivedEmailV2,{adminSecret,eventRegistrationId,key:claim.key!,token:"fresh"});
 expect(payload).toMatchObject({name:"Current name",eventTitle:"Current title",referenceOnly:false});
 const audit=await t.run(ctx=>ctx.db.query("receiptDeliveries").withIndex("by_key",q=>q.eq("key",claim.key!)).unique());
 expect(audit?.eventTitle).toBe("Hidden Gala");
});

for (const gender of ["male", "female"] as const) {
 for (const restriction of [{status:"rejected" as const}, {backgroundCheck:"failed"}]) test(`selected direct reads enforce logistics eligibility ${gender} ${JSON.stringify(restriction)}`, async () => {
  const {t,viewer,eventId}=await fixture(gender);
  const args={eventCode:"hidden-secret-code",sessionHash:"viewer"};
  expect(await t.mutation(api.events.getPublicByCodeFresh,args)).not.toBeNull();
  await t.run(ctx=>ctx.db.patch(viewer,restriction));
  expect(await t.mutation(api.events.getPublicByCodeFresh,args)).toBeNull();
  expect((await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"})).upcoming).toEqual([]);
  await t.mutation(api.events.update,{adminSecret,eventId,visibility:"default"});
  expect(await t.mutation(api.events.getPublicByCodeFresh,args)).not.toBeNull();
  expect(await t.mutation(api.events.getPublicByCodeFresh,{eventCode:args.eventCode})).not.toBeNull();
 });
}

test("identical private reads expire with clock advancement and no database writes", async () => {
 const {t}=await fixture();
 const session=await t.run(ctx=>ctx.db.query("applicantSessions").withIndex("by_sessionHash",q=>q.eq("sessionHash","viewer")).unique());
 const clock=vi.spyOn(Date,"now").mockReturnValue(session!.expiresAt-1);
 const args={eventCode:"hidden-secret-code",sessionHash:"viewer"};
 expect(await t.mutation(api.events.getPublicByCodeFresh,args)).not.toBeNull();
 expect((await t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"})).upcoming).toHaveLength(1);
 clock.mockReturnValue(session!.expiresAt+1);
 expect(await t.mutation(api.events.getPublicByCodeFresh,args)).toBeNull();
 await expect(t.mutation(api.events.getApplicantEventsFresh,{sessionHash:"viewer"})).rejects.toThrow("Unauthorized");
});
