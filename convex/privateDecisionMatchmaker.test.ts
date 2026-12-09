import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";
const secret = "synthetic-private-notes";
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

for(const actor of ["male","female"]) for(const released of [false,true]) test("matchmaker required followup or reason-free withdrawal "+actor+" released="+released,async()=>{
 const w=await fixture();await w.optin();await w.present();
 if(released){for(const sessionHash of ["male","female"])await w.t.mutation(mm.approve,{confirmationAcknowledged:true, sessionHash,matchId:w.matchId});await w.t.mutation(mm.releaseContacts,{adminSecret:secret,matchId:w.matchId});}
 const text="SECRET_MATCHMAKER_REASON_7544";
 const args={sessionHash:actor,matchId:w.matchId,decisionNote:text,decisionRequestId:"synthetic-mm-request-1"};
 const act=()=>released?w.t.mutation(mm.followup,{...args,status:"not_proceeding"}):w.t.mutation(mm.withdraw,{sessionHash:actor,matchId:w.matchId});
 if(!released){
  await expect(w.t.mutation(mm.withdraw,args)).rejects.toThrow();
  expect((await w.t.run(ctx=>ctx.db.get(w.matchId)))?.matchmakerWithdrawnAt).toBeUndefined();
  expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 }
 if(released)for(const decisionNote of [undefined,""," \n "]){
  const before=await w.t.run(ctx=>ctx.db.get(w.matchId));
  await expect(w.t.mutation(mm.followup,{...args,decisionNote,status:"not_proceeding"})).rejects.toThrow("A private reason is required");
  expect(await w.t.run(ctx=>ctx.db.get(w.matchId))).toEqual(before);
  expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 }
 await act();await act();
 const notes=await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:secret,matchId:w.matchId});expect(notes).toHaveLength(released?1:0);if(released)expect(notes[0].note).toBe(text);
 if(!released)expect(await w.t.run(ctx=>ctx.db.query("privateDecisionNotes").collect())).toEqual([]);
 for(const sessionHash of ["male","female","other"])expect(JSON.stringify(await w.t.query(mm.getMine,{sessionHash}))).not.toContain(text);
 expect(JSON.stringify(await w.t.run(async ctx=>({match:await ctx.db.get(w.matchId),outbox:await ctx.db.query("matchmakerNotifications").collect()})))).not.toContain(text);
 await expect(w.t.mutation(mm.withdraw,{matchId:w.matchId,sessionHash:"other"})).rejects.toThrow();
 if(released){await w.t.mutation(mm.followup,{...args,decisionRequestId:"synthetic-mm-request-2",decisionNote:"Another reason",status:"not_proceeding"});expect(await w.t.query(api.privateDecisionNotes.forSelection,{adminSecret:secret,matchId:w.matchId})).toHaveLength(2);}
});
