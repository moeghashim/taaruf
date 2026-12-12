import { convexTest } from "convex-test";
import { beforeEach,afterEach,test,expect,vi } from "vitest";
import schema from "./schema";import {modules} from "./test.setup";import {api} from "./_generated/api";
const adminSecret="synthetic";const all=["name","bio","career","lookingFor","photos"] as const;
beforeEach(()=>{vi.stubEnv("ATTENDANCE_ADMIN_SECRET",adminSecret);vi.useFakeTimers();vi.setSystemTime(1800000000000);});afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
async function fixture(){const t=convexTest(schema,modules);const ownerRegistrationId=await t.run(ctx=>ctx.db.insert("registrations",{publicApplicantNumber:8074,name:"Synthetic Person",email:"private@example.invalid",phone:"5550100",age:30,gender:"male",maritalStatus:"single",education:"Private school",job:"Engineer",shareableBio:"Enjoys reading",spouseRequirement1:"Kind",status:"approved",profileCompletionStatus:"completed",photoSharingPermission:"yes",adminNotes:"Secret notes",createdAt:Date.now()}));const storage=await t.run(ctx=>ctx.storage.store(new Blob(["synthetic"],{type:"image/png"})));await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{imageStorageIds:[storage]}));const args={adminSecret,ownerRegistrationId,fields:[...all],days:1,tokenHash:"a".repeat(64),ownerConsentConfirmed:true,photoConsentConfirmed:true,consentStatement:"Synthetic explicit permission for this link"};const get=(imageIndex?:number)=>t.mutation(api.profileLinksV2.read,{adminSecret,tokenHash:args.tokenHash,...(imageIndex===undefined?{}:{imageIndex})});return {t,args,get,ownerRegistrationId};}
for(let mask=0;mask<32;mask++)test("selection mask "+mask+" exposes only authorized fields and media",async()=>{const {t,args,get}=await fixture();const fields=all.filter((_,i)=>mask&(1<<i));if(!mask){await expect(t.mutation(api.profileLinksV2.issue,{...args,fields})).rejects.toThrow();return;}await t.mutation(api.profileLinksV2.issue,{...args,fields});const result=await get();const profile:Record<string,unknown>={};if(mask&1)profile.name="Synthetic Person";if(mask&2)profile.bio="Enjoys reading";if(mask&4)profile.career="Engineer";if(mask&8)profile.lookingFor=["Kind"];expect(result).toEqual({expiresAt:1800086400000,profile,...(mask&16?{photoCount:1}:{})});if(mask&16)expect(await get(0)).toMatchObject({imageIndex:0});else expect(await get(0)).toBeNull();});
test("every admin operation authenticates",async()=>{const {t,args,ownerRegistrationId}=await fixture();const {id}=await t.mutation(api.profileLinksV2.issue,args);for(const bad of [undefined,"bad"]){await expect(t.mutation(api.profileLinksV2.issue,{...args,adminSecret:bad})).rejects.toThrow("Unauthorized");await expect(t.mutation(api.profileLinksV2.read,{tokenHash:args.tokenHash,adminSecret:bad})).rejects.toThrow("Unauthorized");await expect(t.mutation(api.profileLinksV2.search,{number:8074,adminSecret:bad})).rejects.toThrow("Unauthorized");await expect(t.mutation(api.profileLinksV2.preview,{ownerRegistrationId,fields:[],adminSecret:bad})).rejects.toThrow("Unauthorized");await expect(t.mutation(api.profileLinksV2.list,{adminSecret:bad})).rejects.toThrow("Unauthorized");await expect(t.mutation(api.profileLinksV2.revoke,{id,confirmed:true,adminSecret:bad})).rejects.toThrow("Unauthorized");}});
test("bounds, exact expiry, revocation and current photo withdrawal",async()=>{const {t,args,get,ownerRegistrationId}=await fixture();for(const days of [0,-1,8,Infinity])await expect(t.mutation(api.profileLinksV2.issue,{...args,days})).rejects.toThrow();for(const patch of [{ownerConsentConfirmed:false},{photoConsentConfirmed:false},{consentStatement:""}])await expect(t.mutation(api.profileLinksV2.issue,{...args,...patch})).rejects.toThrow();const grant=await t.mutation(api.profileLinksV2.issue,args);await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{photoSharingPermission:"no"}));expect(await get(0)).toBeNull();await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{photoSharingPermission:"yes"}));vi.setSystemTime(grant.expiresAt-1);expect(await get()).not.toBeNull();vi.setSystemTime(grant.expiresAt);expect(await get()).toBeNull();vi.setSystemTime(1800000000000);await t.mutation(api.profileLinksV2.revoke,{adminSecret,id:grant.id,confirmed:true});expect(await get()).toBeNull();expect(await get(0)).toBeNull();expect((await t.mutation(api.profileLinksV2.list,{adminSecret,history:true})).page).toEqual([expect.objectContaining({id:grant.id,status:"revoked"})]);});
test("availability and restore checks apply on each read",async()=>{const {t,args,get,ownerRegistrationId}=await fixture();await t.mutation(api.profileLinksV2.issue,args);for(const patch of [{archivedAt:1},{securityRetiredAt:1},{status:"pending" as const},{profileCompletionStatus:"in_progress" as const},{lastRestoredArchivedAt:Date.now()}]){await t.run(ctx=>ctx.db.patch(ownerRegistrationId,patch));expect(await get()).toBeNull();expect(await get(0)).toBeNull();await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{archivedAt:undefined,securityRetiredAt:undefined,status:"approved",profileCompletionStatus:"completed",lastRestoredArchivedAt:undefined}));}});

test("authenticated preview resolves actual selected photos without creating grants",async()=>{
 const {t,ownerRegistrationId}=await fixture();
 expect(await t.mutation(api.profileLinksV2.preview,{adminSecret,ownerRegistrationId,fields:["photos"]})).toEqual({profile:{},photoCount:1});
 expect(await t.mutation(api.profileLinksV2.preview,{adminSecret,ownerRegistrationId,fields:["photos"],imageIndex:0})).toEqual({mediaUrl:expect.stringContaining("/api/storage/")});
 expect(await t.mutation(api.profileLinksV2.preview,{adminSecret,ownerRegistrationId,fields:["bio"],imageIndex:0})).toBeNull();
 for(const imageIndex of [-1,0.5,1])expect(await t.mutation(api.profileLinksV2.preview,{adminSecret,ownerRegistrationId,fields:["photos"],imageIndex})).toBeNull();
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{photoSharingPermission:"no"}));
 expect(await t.mutation(api.profileLinksV2.preview,{adminSecret,ownerRegistrationId,fields:["photos"],imageIndex:0})).toBeNull();
 expect(await t.run(ctx=>ctx.db.query("externalProfileGrantsV2").collect())).toEqual([]);
});
test("global register paginates both grant versions, computes status and never exposes credentials",async()=>{
 const {t,args,ownerRegistrationId}=await fixture();
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{publicApplicantNumber:338}));
 const legacy=await t.run(ctx=>ctx.db.insert("externalProfileShares",{ownerRegistrationId,tokenHash:"c".repeat(64),ownerConsentConfirmed:true,createdAt:Date.now(),expiresAt:Date.now()+604800000}));
 const ids=[];
 for(let i=0;i<27;i++)ids.push((await t.mutation(api.profileLinksV2.issue,{...args,tokenHash:i.toString(16).padStart(64,"0")})).id);
 const beforeLegacy=await t.run(ctx=>ctx.db.get(legacy));
 const seen=[];let pos:{source?:"v2"|"legacy";cursor?:string|null}={};
 do{const result=await t.mutation(api.profileLinksV2.list,{adminSecret,...pos});seen.push(...result.page);if(!result.next)break;pos=result.next;}while(true);
 expect(await t.run(ctx=>ctx.db.get(legacy))).toEqual(beforeLegacy);
 expect(seen).toHaveLength(28);expect(new Set(seen.map(g=>g.id)).size).toBe(28);
 expect(seen.find(g=>g.id===legacy)).toMatchObject({source:"legacy",applicantNumber:338,createdBy:null,status:"active"});
 for(const row of seen){expect(row).not.toHaveProperty("tokenHash");expect(row).not.toHaveProperty("url");expect(row).not.toHaveProperty("consentStatement");}
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,search:"missing"})).page).toEqual([]);
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,search:"338"})).page).toHaveLength(25);
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{photoSharingPermission:"no"}));
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret})).page[0]).toMatchObject({status:"active",photos:"withdrawn"});
 await t.mutation(api.profileLinksV2.revoke,{adminSecret,id:ids[26],confirmed:true});
 await t.mutation(api.profileLinksV2.revoke,{adminSecret,id:legacy,confirmed:true});
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,source:"legacy"})).page).toEqual([]);
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,source:"legacy",history:true})).page).toEqual([expect.objectContaining({id:legacy,status:"revoked"})]);
 expect(await t.mutation(api.externalProfileShares.read,{adminSecret,tokenHash:"c".repeat(64)})).toBeNull();
 vi.setSystemTime(1800086400000);
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret})).page).toEqual([]);
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,history:true})).page).toEqual(expect.arrayContaining([expect.objectContaining({status:"expired"})]));
});
test("register and recipient agree about unavailable owners and global withdrawal",async()=>{
 const {t,args,get,ownerRegistrationId}=await fixture();await t.mutation(api.profileLinksV2.issue,args);
 await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{archivedAt:Date.now()}));
 expect(await get()).toBeNull();expect((await t.mutation(api.profileLinksV2.list,{adminSecret})).page).toEqual([]);
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,history:true})).page[0].status).toBe("unavailable");
});

test("legacy expiry and consent status follow unchanged legacy recipient rules",async()=>{
 const {t,ownerRegistrationId}=await fixture();await t.run(ctx=>ctx.db.patch(ownerRegistrationId,{publicApplicantNumber:338}));
 const id=await t.run(ctx=>ctx.db.insert("externalProfileShares",{ownerRegistrationId,tokenHash:"d".repeat(64),ownerConsentConfirmed:true,createdAt:Date.now(),expiresAt:Date.now()+604800000,externalPhotoConsent:{reporter:"Layla",statement:"reports applicant consent",messageId:"7897",inReplyTo:"7895",reportedAt:"2026-12-03T21:39:00Z",recordedAt:Date.now(),actor:"authenticated_shared_admin"}}));
 const read=()=>t.mutation(api.externalProfileShares.read,{adminSecret,tokenHash:"d".repeat(64),imageIndex:0});
 expect(await read()).not.toBeNull();
 await t.run(ctx=>ctx.db.patch(id,{externalPhotoConsentRevokedAt:Date.now()}));expect(await read()).toBeNull();
 expect((await t.mutation(api.profileLinksV2.list,{adminSecret,source:"legacy"})).page[0]).toMatchObject({status:"active",photos:"withdrawn"});
 vi.setSystemTime(1800604800000-1);expect((await t.mutation(api.profileLinksV2.list,{adminSecret,source:"legacy"})).page).toHaveLength(1);
 vi.setSystemTime(1800604800000);expect((await t.mutation(api.profileLinksV2.list,{adminSecret,source:"legacy",history:true})).page[0].status).toBe("expired");
});
