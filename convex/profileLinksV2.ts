import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./adminAuthorization";
import { isSecurityRetired } from "./registrationSecurity";
import { capabilityAllowed } from "./capabilitySecurity";
import type { Doc } from "./_generated/dataModel";
const field = v.union(v.literal("name"), v.literal("bio"), v.literal("career"), v.literal("lookingFor"), v.literal("photos"));
const fields = v.array(field);
const adminSecret = v.optional(v.string());
const DAY = 86400000;
function eligible(owner: Doc<"registrations"> | null) {
 return owner && owner.status === "approved" && owner.profileCompletionStatus === "completed" && owner.archivedAt === undefined && !isSecurityRetired(owner);
}
function project(owner: Doc<"registrations">, selected: string[]) {
 const text = (value?: string) => value && !/[@]|https?:|www\.|(?:\+?\d[\s().-]*){7,}/i.test(value) ? value : null;
 const profile: {name?: string|null; bio?: string|null; career?: string|null; lookingFor?: string[]} = {};
 if(selected.includes("name")) profile.name = text(owner.name);
 if(selected.includes("bio")) profile.bio = text(owner.shareableBio);
 if(selected.includes("career")) profile.career = text(owner.job);
 if(selected.includes("lookingFor")) profile.lookingFor = [owner.spouseRequirement1,owner.spouseRequirement2,owner.spouseRequirement3].map(text).filter((x): x is string => x !== null);
 return profile;
}
export const search = mutation({args:{adminSecret, number:v.number()},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 if(!Number.isSafeInteger(args.number) || args.number < 1) return null;
 const owner=await ctx.db.query("registrations").withIndex("by_publicApplicantNumber",q=>q.eq("publicApplicantNumber",args.number)).unique();
 return eligible(owner) && owner ? {id:owner._id,name:owner.name,number:owner.publicApplicantNumber,photosEligible:owner.photoSharingPermission === "yes"} : null;
}});
export const preview = mutation({args:{adminSecret,ownerRegistrationId:v.id("registrations"),fields,imageIndex:v.optional(v.number())},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 const owner=await ctx.db.get(args.ownerRegistrationId);
 if(!eligible(owner)||!owner) throw new Error("Profile unavailable");
 if(args.imageIndex!==undefined){
  if(!args.fields.includes("photos")||owner.photoSharingPermission!=="yes"||!Number.isSafeInteger(args.imageIndex)||args.imageIndex<0) return null;
  const id=owner.imageStorageIds?.[args.imageIndex];
  if(!id)return null;
  const mediaUrl=await ctx.storage.getUrl(id);
  return mediaUrl?{mediaUrl}:null;
 }
 return {profile:project(owner,args.fields),photoCount:args.fields.includes("photos") && owner.photoSharingPermission === "yes" ? (owner.imageStorageIds??[]).length:0};
}});
export const issue = mutation({args:{adminSecret,ownerRegistrationId:v.id("registrations"),fields,days:v.number(),tokenHash:v.string(),consentStatement:v.string(),ownerConsentConfirmed:v.boolean(),photoConsentConfirmed:v.boolean()},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 if(!args.ownerConsentConfirmed || args.consentStatement.trim().length<10 || args.consentStatement.length>1000) throw new Error("Record current applicant authorization for this link");
 if(![1,3,7].includes(args.days)||!args.fields.length||new Set(args.fields).size!==args.fields.length||!/^[a-f0-9]{64}$/.test(args.tokenHash)) throw new Error("Invalid link settings");
 const owner=await ctx.db.get(args.ownerRegistrationId); const now=Date.now();
 if(!eligible(owner)||!owner||!await capabilityAllowed(ctx,now)) throw new Error("Profile unavailable");
 if(args.fields.includes("photos") && (!args.photoConsentConfirmed || owner.photoSharingPermission!=="yes")) throw new Error("Separate current external photo authorization required");
 if(await ctx.db.query("externalProfileGrantsV2").withIndex("by_tokenHash",q=>q.eq("tokenHash",args.tokenHash)).unique()) throw new Error("Fresh token required");
 const expiresAt=now+args.days*DAY;
 const id=await ctx.db.insert("externalProfileGrantsV2",{version:2,ownerRegistrationId:owner._id,tokenHash:args.tokenHash,fields:args.fields,consentStatement:args.consentStatement.trim(),consentRecordedAt:now,photoConsentConfirmed:args.fields.includes("photos")&&args.photoConsentConfirmed,createdAt:now,expiresAt,createdBy:"authenticated_shared_admin"});
 return {id,expiresAt};
}});
type Grant = Doc<"externalProfileGrantsV2"> | Doc<"externalProfileShares">;
async function accessState(ctx: import("./_generated/server").MutationCtx, grant: Grant, owner: Doc<"registrations"> | null) {
 const legacy = !("version" in grant);
 const revoked = legacy ? grant.consentRevokedAt !== undefined : grant.revokedAt !== undefined;
 const expired = Date.now() >= grant.expiresAt;
 const validConsent = legacy ? grant.ownerConsentConfirmed : !!grant.consentStatement;
 const validDuration = legacy ? grant.expiresAt-grant.createdAt===7*DAY : [DAY,3*DAY,7*DAY].includes(grant.expiresAt-grant.createdAt);
 const available = !!(eligible(owner)&&owner&&(!legacy||owner.publicApplicantNumber===338)&&
  (owner.lastRestoredArchivedAt===undefined||grant.createdAt>owner.lastRestoredArchivedAt)&&validConsent&&validDuration&&await capabilityAllowed(ctx,grant.createdAt));
 const photosSelected = legacy ? !!grant.externalPhotoConsent : grant.fields.includes("photos");
 const photosAllowed = photosSelected && (legacy ? grant.externalPhotoConsentRevokedAt===undefined : grant.photoConsentConfirmed) && owner?.photoSharingPermission==="yes";
 return {status:revoked?"revoked":expired?"expired":available?"active":"unavailable",photos:photosSelected?(photosAllowed?"authorized":"withdrawn"):"not included"};
}
export const list = mutation({args:{adminSecret,source:v.optional(v.union(v.literal("v2"),v.literal("legacy"))),cursor:v.optional(v.union(v.string(),v.null())),search:v.optional(v.string()),history:v.optional(v.boolean())},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 const source=args.source??"v2";
 const opts={numItems:25,cursor:args.cursor??null};
 const result=source==="v2"?await ctx.db.query("externalProfileGrantsV2").order("desc").paginate(opts):await ctx.db.query("externalProfileShares").order("desc").paginate(opts);
 const page=[];
 const term=(args.search??"").trim().toLowerCase();
 for(const grant of result.page){
  const owner=await ctx.db.get(grant.ownerRegistrationId);
  const state=await accessState(ctx,grant,owner);
  if((state.status!=="active")!==!!args.history)continue;
  if(term&&!owner?.name.toLowerCase().includes(term)&&String(owner?.publicApplicantNumber??"")!==term)continue;
  const legacy=!("version" in grant);
  page.push({id:grant._id,source,applicantName:owner?.name??null,applicantNumber:owner?.publicApplicantNumber??null,
   fields:legacy?["name","bio","career","lookingFor","age","gender","prayerCommitment",...(grant.externalPhotoConsent?["photos"]:[])]:grant.fields,
   createdAt:grant.createdAt,createdBy:legacy?null:grant.createdBy??null,expiresAt:grant.expiresAt,...state});
 }
 return {page,next:!result.isDone?{source,cursor:result.continueCursor}:source==="v2"?{source:"legacy" as const,cursor:null}:null};
}});
export const revoke = mutation({args:{adminSecret,id:v.union(v.id("externalProfileGrantsV2"),v.id("externalProfileShares")),confirmed:v.literal(true)},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret); const grant=await ctx.db.get(args.id);
 if(grant){
  if("version" in grant){if(grant.revokedAt===undefined)await ctx.db.patch(grant._id,{revokedAt:Date.now()});}
  else if(grant.consentRevokedAt===undefined)await ctx.db.patch(grant._id,{consentRevokedAt:Date.now()});
 }
 return null;
}});
export const read = mutation({args:{adminSecret,tokenHash:v.string(),imageIndex:v.optional(v.number())},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 const grant=await ctx.db.query("externalProfileGrantsV2").withIndex("by_tokenHash",q=>q.eq("tokenHash",args.tokenHash)).unique();
 if(!grant)return null;
 const owner=await ctx.db.get(grant.ownerRegistrationId);
 if((await accessState(ctx,grant,owner)).status!=="active"||!owner)return null;
 const images=grant.fields.includes("photos")&&grant.photoConsentConfirmed&&owner.photoSharingPermission==="yes" ? owner.imageStorageIds??[]:[];
 if(args.imageIndex!==undefined){
  if(!Number.isSafeInteger(args.imageIndex)||args.imageIndex<0||args.imageIndex>=images.length)return null;
  const mediaUrl=await ctx.storage.getUrl(images[args.imageIndex]);
  return mediaUrl?{expiresAt:grant.expiresAt,mediaUrl,imageIndex:args.imageIndex}:null;
 }
 return {expiresAt:grant.expiresAt,...(grant.fields.includes("photos")?{photoCount:images.length}:{}),profile:project(owner,grant.fields)};
}});
