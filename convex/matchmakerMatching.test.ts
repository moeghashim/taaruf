import { commitment } from "./finalCommitment";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
const secret = "synthetic-matchmaker";
beforeEach(() => vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret));
afterEach(() => vi.unstubAllEnvs());
const mm = api.matchmakerMatching;
async function fixture() {
 const t = convexTest(schema, modules);
 const ids = await t.run(async ctx => {
  const base = {age:30, maritalStatus:"single", education:"College", job:"Engineer", phone:"5550100", status:"approved" as const, profileCompletionStatus:"completed" as const, searchStatus:"active" as const, createdAt:1};
  const male = await ctx.db.insert("registrations", {...base, name:"Private Man", gender:"male", email:"man@example.invalid", publicApplicantNumber:101});
  const female = await ctx.db.insert("registrations", {...base, name:"Private Woman", gender:"female", email:"woman@example.invalid", publicApplicantNumber:102});
  const other = await ctx.db.insert("registrations", {...base, name:"Other", gender:"male", email:"other@example.invalid"});
  for (const [registrationId, sessionHash] of [[male,"male"],[female,"female"],[other,"other"]] as const) await ctx.db.insert("applicantSessions", {registrationId, sessionHash, createdAt:Date.now(), expiresAt:Date.now()+100000});
  return {male,female,other};
 });
 const matchId = await t.mutation(api.matches.create, {adminSecret:secret, maleRegistrationId:ids.male, femaleRegistrationId:ids.female, adminNotes:"secret note"});
 await t.mutation(internal.matchmakerMatching.prepareEmailActivation, {});
 await t.run(async ctx => {const s = await ctx.db.query("settings").withIndex("by_key", q => q.eq("key", "matchmakerEmailActivationAt")).unique(); await ctx.db.patch(s!._id, {value: String(Date.now()-1000)});});
 const present = () => t.mutation(mm.present,{adminSecret:secret,matchId,emailReady:true});
 const optin = async () => {for (const sessionHash of ["male","female"]) await t.mutation(mm.setConsent,{sessionHash,optedIn:true});};
 return {t,...ids,matchId,present,optin};
}
test("draft is invisible, cannot approve or notify; consent defaults false",async()=>{
 const {t,matchId,male}=await fixture();
 expect(await t.query(mm.getMine,{sessionHash:"male"})).toMatchObject({optedIn:false,matches:[]});
 await expect(t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:"male",matchId})).rejects.toThrow("unavailable");
 await expect(t.mutation(mm.claimNotification,{adminSecret:secret,matchId,recipientId:male})).rejects.toThrow("unavailable");
 expect(await t.run(ctx=>ctx.db.query("matchmakerNotifications").collect())).toEqual([]);
});
test("both explicit consents rechecked on present, no partial notifications",async()=>{
 const {t,matchId,present,optin}=await fixture();
 await expect(present()).rejects.toThrow("Both applicants must opt in");
 await t.mutation(mm.setConsent,{sessionHash:"male",optedIn:true});
 await expect(present()).rejects.toThrow("Both applicants must opt in");
 await optin(); await t.mutation(mm.setConsent,{sessionHash:"female",optedIn:false});
 await expect(present()).rejects.toThrow("Both applicants must opt in");
 expect((await t.run(ctx=>ctx.db.get(matchId)))?.matchmakerPresentedAt).toBeUndefined();
 expect(await t.run(ctx=>ctx.db.query("matchmakerNotifications").collect())).toEqual([]);
});
test("presentation idempotent; DTO excludes admin, contact, capabilities and unconsented photos",async()=>{
 const {t,optin,present}=await fixture(); await optin();
 expect(await present()).toEqual({alreadyPresented:false}); expect(await present()).toEqual({alreadyPresented:true});
 const result=await t.query(mm.getMine,{sessionHash:"male"});
 expect(result.matches).toHaveLength(1);expect(result.matches[0].partner?.images).toEqual([]);
 const json=JSON.stringify(result); for(const sensitive of ["Private Woman","woman@example.invalid","5550100","secret note","profileAccessToken"]) expect(json).not.toContain(sensitive);
 expect(await t.run(ctx=>ctx.db.query("matchmakerNotifications").collect())).toHaveLength(2);
 expect(await t.run(ctx=>ctx.db.query("interests").collect())).toEqual([]);
});
test("notification permanent claim prevents repeat and ambiguous failure resend",async()=>{
 const {t,optin,present,matchId,male}=await fixture();await optin();await present();
 const args={adminSecret:secret,matchId,recipientId:male};
 const first=await t.mutation(mm.claimNotification,args);expect(first).not.toBeNull();
 expect(await t.mutation(mm.claimNotification,args)).toBeNull();
 await t.mutation(mm.recordNotification,{adminSecret:secret,deliveryId:first!.deliveryId,sent:false});
 expect(await t.mutation(mm.claimNotification,args)).toBeNull();
 await present(); expect(await t.mutation(mm.claimNotification,args)).toBeNull();
});
test("global optout independent from match approval, withdrawal closes only match",async()=>{
 const {t,optin,present,matchId}=await fixture(); await optin();await present();
 await t.mutation(mm.setConsent,{sessionHash:"male",optedIn:false});
 expect((await t.query(mm.getMine,{sessionHash:"male"})).matches).toHaveLength(1);
 await t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:"male",matchId});
 await t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:"female",matchId});
 expect((await t.query(mm.getMine,{sessionHash:"female"})).optedIn).toBe(true);
 await expect(t.mutation(mm.releaseContacts,{adminSecret:secret,matchId})).rejects.toThrow("not active");
 await expect(present()).rejects.toThrow("unavailable");
 await expect(t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:"male",matchId})).rejects.toThrow("unavailable");
});
test("both approvals and explicit admin release; shared history retained after optout, followups isolated",async()=>{
 const {t,optin,present,matchId,male,female}=await fixture();await optin();await present();
 const release=()=>t.mutation(mm.releaseContacts,{adminSecret:secret,matchId});
 await expect(release()).rejects.toThrow("Both applicants");
 await t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:"male",matchId});await expect(release()).rejects.toThrow("Both applicants");
 await t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:"female",matchId});
 expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0].contactShared).toBe(false);
 await release();await release();
 await t.mutation(mm.setConsent,{sessionHash:"male",optedIn:false});
 await expect(t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:"male",matchId})).rejects.toThrow("retained");
 const view=(await t.query(mm.getMine,{sessionHash:"male"})).matches[0];expect(view.partner?.email).toBe("woman@example.invalid");
 for(const [sessionHash,status] of [["male","contact_made"],["female","engaged"],["male","getting_to_know"],["male","not_proceeding"]] as const) await t.mutation(mm.followup,{...(status === "not_proceeding" ? {decisionNote:"Synthetic decision reason"} : {}),sessionHash,matchId,status});
 const m=await t.run(ctx=>ctx.db.get(matchId));expect(m?.maleFollowup).toMatchObject({status:"not_proceeding",authorRegistrationId:male,updatedAt:expect.any(Number)});expect(m?.femaleFollowup).toMatchObject({status:"engaged",authorRegistrationId:female});
});
test("unauthenticated, expired and unrelated users cannot mutate or inspect pair",async()=>{
 const {t,optin,present,matchId}=await fixture(); await optin();await present();
 await expect(t.query(mm.getMine,{sessionHash:"bad"})).rejects.toThrow("Unauthorized");
 for(const fn of [mm.approve,mm.withdraw]) await expect(t.mutation(fn,{sessionHash:"other",matchId})).rejects.toThrow("unavailable");
 await expect(t.mutation(mm.followup,{sessionHash:"other",matchId,status:"engaged"})).rejects.toThrow("unavailable");
 await expect(t.mutation(mm.present,{matchId,adminSecret:"bad"})).rejects.toThrow("Unauthorized");
 expect((await t.query(mm.getMine,{sessionHash:"other"})).matches).toEqual([]);
 await t.run(async ctx=>{const s=await ctx.db.query("applicantSessions").withIndex("by_sessionHash",q=>q.eq("sessionHash","male")).unique();await ctx.db.patch(s!._id,{expiresAt:0});});
 await expect(t.mutation(mm.setConsent,{sessionHash:"male",optedIn:false})).rejects.toThrow("Unauthorized");
});
test("legacy shared manual record visible without inferred global optin; never re-presented",async()=>{
 const {t,matchId,present}=await fixture(); await t.run(ctx=>ctx.db.patch(matchId,{status:"closed",adminReleasedAt:1}));
 const result=await t.query(mm.getMine,{sessionHash:"male"}); expect(result.optedIn).toBe(false);expect(result.matches[0].contactShared).toBe(true);
 await expect(t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:"male",matchId})).rejects.toThrow("retained");await expect(present()).rejects.toThrow();
});
test("photo permission revocation and closed match stop new photo URLs",async()=>{
 const {t,female,optin,present,matchId}=await fixture();const storageId=await t.run(ctx=>ctx.storage.store(new Blob(["synthetic"])));
 await t.run(ctx=>ctx.db.patch(female,{imageStorageIds:[storageId],photoSharingPermission:"yes"}));await optin();await present();
 expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0].partner?.images).toHaveLength(1);
 await t.run(ctx=>ctx.db.patch(female,{photoSharingPermission:"no"}));expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0].partner?.images).toEqual([]);
 await t.run(ctx=>ctx.db.patch(female,{photoSharingPermission:"yes"}));await t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:"male",matchId});expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0].partner).toBeNull();
});
test("eligibility rechecked after draft and followup forbidden before sharing",async()=>{
 const {t,optin,present,matchId,female}=await fixture();await optin();await t.run(ctx=>ctx.db.patch(female,{searchStatus:"paused"}));await expect(present()).rejects.toThrow("actively searching");
 await t.run(ctx=>ctx.db.patch(female,{searchStatus:"active"}));await present();await expect(t.mutation(mm.followup,{sessionHash:"male",matchId,status:"engaged"})).rejects.toThrow("must be shared");
});

test("notification bookkeeping cannot fabricate contact release and admin resets retain presented history",async()=>{
 const {t,matchId,male,female,optin,present}=await fixture();
 await expect(t.mutation(api.matches.markContactSharedNotificationSent,{adminSecret:secret,id:matchId,sent:true})).rejects.toThrow("Contacts must be released");
 expect((await t.query(mm.getMine,{sessionHash:"male"})).matches).toEqual([]);
 await optin();await present();
 for(const fn of [api.matches.resetPair,api.matches.deletePairConnection]) await expect(t.mutation(fn,{adminSecret:secret,registrationAId:male,registrationBId:female})).rejects.toThrow("retained");
 expect(await t.run(ctx=>ctx.db.get(matchId))).not.toBeNull();
});


test.each(["paused", "closed", "declined"] as const)("%s introductions retain or release commitment according to lifecycle", async status => {
 const {t,optin,present,matchId,male}=await fixture();await optin();await present();
 for(const sessionHash of ["male","female"]) await t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash,matchId});
 await t.mutation(api.matches.updateStatus,{adminSecret:secret,id:matchId,status});
 expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0]).toMatchObject({canWithdraw:false,canApprove:false});
 await expect(t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:"male",matchId})).rejects.toThrow("unavailable");
 if (status === "paused") {
  await expect(t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:"male",matchId})).rejects.toThrow("private reason");
 } else {
  expect(await t.run(ctx => commitment(ctx, male))).toBeNull();
  await t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:"male",matchId});
  expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0]).toMatchObject({partner:null,canWithdraw:false});
 }
 await expect(t.mutation(mm.releaseContacts,{adminSecret:secret,matchId})).rejects.toThrow();
});

test.each([false,true])("missing partner retains introduction history (shared=%s)",async shared=>{
 const {t,optin,present,matchId,female}=await fixture();await optin();await present();
 expect((await t.query(mm.getMine,{sessionHash:"male"})).matches[0].canApprove).toBe(true);
 if(shared){
  for(const sessionHash of ["male","female"]) await t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash,matchId});
  await t.mutation(mm.releaseContacts,{adminSecret:secret,matchId});
  await t.mutation(mm.followup,{sessionHash:"female",matchId,status:"contact_made"});
 }
 const before=await t.run(ctx=>ctx.db.get(matchId));
 await t.run(ctx=>ctx.db.delete(female));
 const result=await t.query(mm.getMine,{sessionHash:"male"});
 expect(result.matches).toHaveLength(1);
 expect(result.matches[0]).toMatchObject({_id:matchId,partner:null,contactShared:shared,canWithdraw:!shared,canApprove:false,presentedAt:before?.matchmakerPresentedAt});
 expect(result.matches[0]).not.toHaveProperty("partnerFollowup");
 expect(await t.run(ctx=>ctx.db.get(matchId))).toEqual(before);
 expect(JSON.stringify(result)).not.toContain("woman@example.invalid");
 expect((await t.query(mm.getMine,{sessionHash:"other"})).matches).toEqual([]);
});

test("disabled presentation never becomes historical queue",async()=>{
 const {t,optin,matchId,male}=await fixture();await optin();
 await t.mutation(mm.present,{adminSecret:secret,matchId,emailReady:false});
 await t.mutation(mm.present,{adminSecret:secret,matchId,emailReady:true});
 expect(await t.mutation(mm.claimNotification,{adminSecret:secret,matchId,recipientId:male})).toBeNull();
 expect((await t.run(ctx=>ctx.db.query("matchmakerNotifications").collect())).every(n=>n.status==="failed" && n.activationAt===undefined)).toBe(true);
});
test("legacy pending rows without activation stamp cannot send",async()=>{
 const {t,optin,present,matchId,male}=await fixture();await optin();await present();
 await t.run(async ctx=>{for(const n of await ctx.db.query("matchmakerNotifications").collect())await ctx.db.patch(n._id,{activationAt:undefined});});
 expect(await t.mutation(mm.claimNotification,{adminSecret:secret,matchId,recipientId:male})).toBeNull();
});
test("activation is immutable and readiness requires admin",async()=>{
 const {t}=await fixture();const first=await t.mutation(internal.matchmakerMatching.prepareEmailActivation,{});
 expect(await t.mutation(internal.matchmakerMatching.prepareEmailActivation,{})).toEqual(first);
 await expect(t.query(mm.emailReadiness,{})).rejects.toThrow("Unauthorized");
});
test("partner optout prevents recipient send",async()=>{
 const {t,optin,present,matchId,male}=await fixture();await optin();await present();
 await t.mutation(mm.setConsent,{sessionHash:"female",optedIn:false});
 expect(await t.mutation(mm.claimNotification,{adminSecret:secret,matchId,recipientId:male})).toBeNull();
});

test('generic settings cannot create or change matching activation cutoff', async () => {
 const t = convexTest(schema, modules);
 const key = 'matchmakerEmailActivationAt';
 await expect(t.mutation(api.settings.set, {adminSecret:secret,key,value:'1'})).rejects.toThrow('immutable');
 expect(await t.query(mm.emailReadiness,{adminSecret:secret})).toEqual({activationAt:null});
 const original = await t.mutation(internal.matchmakerMatching.prepareEmailActivation,{});
 for (const value of ['1',String(original.activationAt+1),'invalid','0']) {
  await expect(t.mutation(api.settings.set,{adminSecret:secret,key,value})).rejects.toThrow('immutable');
  expect(await t.query(mm.emailReadiness,{adminSecret:secret})).toEqual(original);
 }
 expect(await t.mutation(internal.matchmakerMatching.prepareEmailActivation,{})).toEqual(original);
});

test("both roles see only their own matchmaker decision; admin retains counterpart agreement", async () => {
 const {t,optin,present,matchId}=await fixture(); await optin(); await present();
 for (const [viewer, partner] of [["male","female"],["female","male"]]) {
  await t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:partner,matchId});
  const row=(await t.query(mm.getMine,{sessionHash:viewer})).matches[0];
  expect(row).not.toHaveProperty("partnerApproval"); expect(row).not.toHaveProperty("partnerFollowup");
  expect(row.myApproval).toBe(viewer === "female");
 }
 const admin=await t.query(api.matches.getById,{adminSecret:secret,id:matchId});
 expect(admin?.maleMatchmakerApprovalAt).toEqual(expect.any(Number));
 expect(admin?.femaleMatchmakerApprovalAt).toEqual(expect.any(Number));
});

for (const first of ['male','female']) test('final status first=' + first, async () => {
 const f=await fixture(); await f.optin(); await f.present();
 const other=first==='male'?'female':'male';
 await f.t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:first,matchId:f.matchId});
 expect((await f.t.query(mm.getMine,{sessionHash:first})).matches[0].approvalNote).toBe(first==='male'?'awaiting_sister':'awaiting_brother');
 expect((await f.t.query(mm.getMine,{sessionHash:other})).matches[0].approvalNote).toBeNull();
 await f.t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:other,matchId:f.matchId});
 await f.t.mutation(mm.approve,{confirmationAcknowledged:true,sessionHash:other,matchId:f.matchId});
 for(const sessionHash of [first,other]) { const m=(await f.t.query(mm.getMine,{sessionHash})).matches[0]; expect(m.approvalNote).toBe('both_approved'); expect(m.contactShared).toBe(false); expect(m.partner).not.toHaveProperty('email'); }
 await f.t.run(ctx=>ctx.db.patch(f.matchId,{status:'paused'}));
 expect((await f.t.query(mm.getMine,{sessionHash:first})).matches[0].approvalNote).toBeNull();
});

test('blocked before own approval is unavailable without exposing the reason',async()=>{
 const f=await fixture();await f.optin();await f.present();
 await f.t.run(async ctx=>{const m=await ctx.db.insert('matches',{maleRegistrationId:f.other,femaleRegistrationId:f.female,interestType:'mutual_interest',status:'reviewing',createdAt:Date.now(),updatedAt:Date.now()});await ctx.db.patch(f.female,{activeMatchId:m});});
 const m=(await f.t.query(mm.getMine,{sessionHash:'male'})).matches[0];expect(m.connectionNotice).toBe('unavailable');expect(m.approvalNote).toBeNull();expect(m.myApproval).toBe(false);expect(m.canApprove).toBe(false);expect(JSON.stringify(m)).not.toContain(f.other);
});

test.each(["male", "female"] as const)("multiple presented introductions reserve only own final (%s), durable hold and private exit", async first => {
 const {t,male,female,other,matchId,optin,present}=await fixture(); await optin(); await present();
 const second = await t.run(async ctx => {
  const counterpart = first === "female" ? other : await ctx.db.insert("registrations",{name:"Second",gender:"female",age:30,maritalStatus:"single",education:"College",job:"Test",phone:"555",status:"approved",email:"second@example.invalid",createdAt:1});
  return await ctx.db.insert("matches",{maleRegistrationId:first === "male" ? male : counterpart, femaleRegistrationId:first === "male" ? counterpart : female, interestType:"admin_suggested",status:"reviewing",matchmakerPresentedAt:Date.now(),createdAt:Date.now(),updatedAt:Date.now()});
 });
 const actor = first === "male" ? male : female, partner = first === "male" ? female : male;
 await expect(t.mutation(mm.approve,{sessionHash:first,matchId})).rejects.toThrow("acknowledgement");
 await t.mutation(mm.approve,{sessionHash:first,matchId,confirmationAcknowledged:true});
 expect(await t.run(ctx=>commitment(ctx,actor))).toMatchObject({matchId});
 expect(await t.run(ctx=>commitment(ctx,partner))).toBeNull();
 expect((await t.query(mm.getMine,{sessionHash:first})).matches.find(m=>m._id===second)).toMatchObject({holdStatus:"held",partner:null,canApprove:false});
 await expect(t.mutation(mm.withdraw,{decisionNote:"Synthetic reason",sessionHash:first,matchId})).rejects.toThrow("private reason");
 await expect(t.mutation(mm.closeConnection,{sessionHash:first,matchId})).rejects.toThrow("reason");
 await t.mutation(mm.closeConnection,{sessionHash:first,matchId,decisionNote:"Private close"});
 expect((await t.query(mm.getMine,{sessionHash:first})).matches.find(m=>m._id===second)).toMatchObject({holdStatus:"reopen_available",partner:null});
 await expect(t.mutation(mm.approve,{sessionHash:first,matchId:second,confirmationAcknowledged:true})).rejects.toThrow("hold");
 await t.mutation(mm.reopenHeldConnection,{sessionHash:first,matchId:second});
 expect(await t.run(ctx=>ctx.db.get(second))).toMatchObject({matchmakerConsentHistory:[{reopenedBy:actor}]});
 await t.mutation(mm.approve,{sessionHash:first,matchId:second,confirmationAcknowledged:true});
 expect(JSON.stringify(await t.query(mm.getMine,{sessionHash:first === "male" ? "female" : "male"}))).not.toContain("Private close");
});
test.each([false,true])("close serializes with second approval (%s)",async secondFirst=>{
 const {t,matchId,optin,present,male,female}=await fixture();await optin();await present();
 await t.mutation(mm.approve,{sessionHash:"male",matchId,confirmationAcknowledged:true});
 if(secondFirst) await t.mutation(mm.approve,{sessionHash:"female",matchId,confirmationAcknowledged:true});
 await t.mutation(mm.closeConnection,{sessionHash:"male",matchId,decisionNote:"Private"});
 await expect(t.mutation(mm.approve,{sessionHash:"female",matchId,confirmationAcknowledged:true})).rejects.toThrow();
 expect(await t.run(ctx=>commitment(ctx,male))).toBeNull();expect(await t.run(ctx=>commitment(ctx,female))).toBeNull();
 await expect(t.mutation(mm.releaseContacts,{adminSecret:secret,matchId})).rejects.toThrow();
});

test("manual competing finals and close-vs-approval remain atomic",async()=>{
 const {t,matchId,optin,present,male,other,female}=await fixture();await optin();await present();
 const alternative=await t.run(ctx=>ctx.db.insert("matches",{maleRegistrationId:other,femaleRegistrationId:female,interestType:"admin_suggested",status:"reviewing",matchmakerPresentedAt:2,createdAt:2,updatedAt:2}));
 const competing=await Promise.allSettled([matchId,alternative].map(id=>t.mutation(mm.approve,{sessionHash:"female",matchId:id,confirmationAcknowledged:true})));
 expect(competing.filter(r=>r.status==="fulfilled")).toHaveLength(1);
 const chosen=(await t.run(ctx=>commitment(ctx,female)))!.matchId!;
 const partnerHash=chosen===matchId?"male":"other";
 const race=await Promise.allSettled([
  t.mutation(mm.closeConnection,{sessionHash:"female",matchId:chosen,decisionNote:"Private concurrent close"}),
  t.mutation(mm.approve,{sessionHash:partnerHash,matchId:chosen,confirmationAcknowledged:true}),
 ]);
 expect(race[0].status).toBe("fulfilled");
 expect(await t.run(ctx=>ctx.db.get(chosen))).toMatchObject({status:"closed"});
 for(const id of [male,female,other]) expect(await t.run(ctx=>commitment(ctx,id))).toBeNull();
});
test("manual legacy approval timestamps are not new explicit consent",async()=>{
 const {t,matchId,optin,present}=await fixture();await optin();await present();
 await t.run(ctx=>ctx.db.patch(matchId,{maleMatchmakerApprovalAt:1,femaleMatchmakerApprovalAt:1}));
 await expect(t.mutation(mm.releaseContacts,{adminSecret:secret,matchId})).rejects.toThrow("final approval");
 await expect(t.mutation(mm.approve,{sessionHash:"male",matchId})).rejects.toThrow("acknowledgement");
 for(const sessionHash of ["male","female"]) await t.mutation(mm.approve,{sessionHash,matchId,confirmationAcknowledged:true});
 await t.mutation(mm.releaseContacts,{adminSecret:secret,matchId});
});

test.each(["male","female"])("paused pre-release commitment retains a private owner exit (%s)",async sessionHash=>{
 const f=await fixture();await f.optin();await f.present();
 const actor=sessionHash==="male"?f.male:f.female;
 const alternative=await f.t.run(async ctx=>{
  const now=Date.now();
  const outsider=await ctx.db.insert("registrations",{name:"Independent",gender:sessionHash==="male"?"female":"male",email:"independent@paused.invalid",phone:"555",age:30,maritalStatus:"single",education:"College",job:"Test",status:"approved",createdAt:now});
  return ctx.db.insert("matches",{maleRegistrationId:sessionHash==="male"?actor:outsider,femaleRegistrationId:sessionHash==="female"?actor:outsider,interestType:"admin_suggested",matchmakerPresentedAt:now,status:"reviewing",createdAt:now,updatedAt:now});
 });
 await f.t.mutation(mm.approve,{sessionHash,matchId:f.matchId,confirmationAcknowledged:true});
 await f.t.mutation(api.matches.updateStatus,{adminSecret:secret,id:f.matchId,status:"paused"});
 expect(await f.t.run(ctx=>commitment(ctx,actor))).toMatchObject({matchId:f.matchId});
 expect((await f.t.query(mm.getMine,{sessionHash})).matches.find(m=>m._id===f.matchId)).toMatchObject({status:"paused",canCloseCommitment:true,canApprove:false,canWithdraw:false});
 await expect(f.t.mutation(mm.withdraw,{sessionHash,matchId:f.matchId})).rejects.toThrow("private reason");
 await expect(f.t.mutation(mm.closeConnection,{sessionHash,matchId:f.matchId})).rejects.toThrow("reason");
 expect((await f.t.run(ctx=>ctx.db.get(f.matchId)))?.status).toBe("paused");
 expect(await f.t.run(ctx=>commitment(ctx,actor))).toMatchObject({matchId:f.matchId});
 await f.t.mutation(mm.closeConnection,{sessionHash,matchId:f.matchId,decisionNote:"Private paused exit",decisionRequestId:"paused-exit-request-123"});
 await f.t.mutation(mm.closeConnection,{sessionHash,matchId:f.matchId,decisionNote:"Private paused exit",decisionRequestId:"paused-exit-request-123"});
 expect((await f.t.run(ctx=>ctx.db.get(f.matchId)))?.status).toBe("closed");
 expect(await f.t.run(ctx=>commitment(ctx,actor))).toBeNull();
 const chosen=(await f.t.query(mm.getMine,{sessionHash})).matches.find(m=>m._id===alternative);
 expect(chosen).toMatchObject({holdStatus:"reopen_available",myApproval:false});
 for(const viewer of ["male","female"]){
  const receipt=(await f.t.query(mm.getMine,{sessionHash:viewer})).matches.find(m=>m._id===f.matchId);
  expect(receipt).toMatchObject({status:"closed",partner:null,connectionNotice:"closed"});
  expect(JSON.stringify(receipt)).not.toContain("Private paused exit");
 }
 const notes=await f.t.query(api.privateDecisionNotes.forSelection,{adminSecret:secret,matchId:f.matchId});
 expect(notes).toHaveLength(1);expect(notes[0].note).toBe("Private paused exit");
});
