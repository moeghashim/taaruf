import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

// Independent projection tests do not mock the erasure release gate and do not
// infer intentional deletion from an absent registration.
async function fixture(visibility: "internal_only" | "admin_actionable", tombstone: boolean) {
 const t = convexTest(schema, modules);
 const ids = await t.run(async ctx => {
  const base = { name: "Synthetic", email: "synthetic@example.invalid", phone: "555", age: 30, gender: "male" as const, maritalStatus: "single", education: "bachelor", job: "synthetic", status: "approved" as const, createdAt: 1 };
  const target = await ctx.db.insert("registrations", base);
  const viewer = await ctx.db.insert("registrations", {...base, email:"viewer@example.invalid", gender:"female"});
  const stranger = await ctx.db.insert("registrations", {...base, email:"stranger@example.invalid"});
  const event = await ctx.db.insert("events", {title:"Synthetic",eventCode:"synthetic",eventMonth:"2026-12",series:"synthetic",location:"synthetic",startsAt:1,endsAt:2,status:"completed",maleCapacity:1,femaleCapacity:1,createdAt:1,updatedAt:1});
  const interest = await ctx.db.insert("interests", {fromRegistrationId:target,toRegistrationId:viewer,eventId:event,source:"admin_entered",status:"closed",visibility,createdAt:1,updatedAt:1});
  for (const [registrationId, sessionHash] of [[viewer,"viewer"],[stranger,"stranger"]] as const) await ctx.db.insert("applicantSessions",{registrationId,sessionHash,expiresAt:Date.now()+60000,createdAt:Date.now(),lastUsedAt:Date.now()});
  if(tombstone) await ctx.db.insert("deletedApplicants",{registrationId:target,applicantNumber:7623,feeStatus:"unknown",fingerprint:"private-fingerprint",confirmation:"DELETE 7623"});
  await ctx.db.delete(target);
  return {target, viewer, stranger, interest};
 });
 return {t,...ids};
}
test("verified deleted history is capability-free and participant-only",async()=>{
 const {t,interest}=await fixture("admin_actionable",true);
 const d=await t.query(api.applicantInterests.getDashboard,{sessionHash:"viewer"});
 expect(d.history).toEqual([{interestId:interest,status:"closed",counterpart:{kind:"deleted",name:"Deleted applicant",canViewProfile:false,canViewPhotos:false,canContact:false,canMatch:false},ownInitialDecision:null,ownFinalApproval:"pending",ownDecision:null}]);
 expect(JSON.stringify(d.history)).not.toMatch(/private-fingerprint|DELETE 7623|example.invalid|profileUrl|imageUrl|phone/);
 expect((await t.query(api.applicantInterests.getDashboard,{sessionHash:"stranger"})).history).toEqual([]);
 await expect(t.query(api.applicantInterests.getDashboard,{sessionHash:"missing"})).rejects.toThrow("Unauthorized");
 await expect(t.query(api.applicantInterests.getDashboard,{sessionHash:"viewer",connectionId:interest})).rejects.toThrow("Connection unavailable");
});
test("internal-only inbound remains undisclosed despite verified deletion",async()=>{
 const {t}=await fixture("internal_only",true);
 expect((await t.query(api.applicantInterests.getDashboard,{sessionHash:"viewer"})).history).toEqual([]);
});
test("unproven missing applicant is not labelled deliberately deleted",async()=>{
 const {t}=await fixture("admin_actionable",false);
 expect(JSON.stringify((await t.query(api.applicantInterests.getDashboard,{sessionHash:"viewer"})).history)).not.toContain("Deleted applicant");
});
