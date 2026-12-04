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
export const preview = mutation({args:{adminSecret,ownerRegistrationId:v.id("registrations"),fields},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 const owner=await ctx.db.get(args.ownerRegistrationId);
 if(!eligible(owner)||!owner) throw new Error("Profile unavailable");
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
 const id=await ctx.db.insert("externalProfileGrantsV2",{version:2,ownerRegistrationId:owner._id,tokenHash:args.tokenHash,fields:args.fields,consentStatement:args.consentStatement.trim(),consentRecordedAt:now,photoConsentConfirmed:args.fields.includes("photos")&&args.photoConsentConfirmed,createdAt:now,expiresAt});
 return {id,expiresAt};
}});
export const list = mutation({args:{adminSecret,ownerRegistrationId:v.id("registrations")},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 const grants=await ctx.db.query("externalProfileGrantsV2").withIndex("by_ownerRegistrationId",q=>q.eq("ownerRegistrationId",args.ownerRegistrationId)).order("desc").take(100);
 return grants.map(g=>({id:g._id,fields:g.fields,expiresAt:g.expiresAt,revoked:g.revokedAt!==undefined,expired:Date.now()>=g.expiresAt}));
}});
export const revoke = mutation({args:{adminSecret,id:v.id("externalProfileGrantsV2")},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret); const grant=await ctx.db.get(args.id);
 if(grant && grant.revokedAt===undefined) await ctx.db.patch(grant._id,{revokedAt:Date.now()});
 return null;
}});
export const read = mutation({args:{adminSecret,tokenHash:v.string(),imageIndex:v.optional(v.number())},handler:async(ctx,args)=>{
 requireAdmin(args.adminSecret);
 const grant=await ctx.db.query("externalProfileGrantsV2").withIndex("by_tokenHash",q=>q.eq("tokenHash",args.tokenHash)).unique();
 if(!grant||grant.version!==2||grant.revokedAt!==undefined||Date.now()>=grant.expiresAt||![DAY,3*DAY,7*DAY].includes(grant.expiresAt-grant.createdAt)||!grant.consentStatement||!await capabilityAllowed(ctx,grant.createdAt)) return null;
 const owner=await ctx.db.get(grant.ownerRegistrationId);
 if(!eligible(owner)||!owner||(owner.lastRestoredArchivedAt!==undefined&&grant.createdAt<=owner.lastRestoredArchivedAt)) return null;
 const images=grant.fields.includes("photos")&&grant.photoConsentConfirmed&&owner.photoSharingPermission==="yes" ? owner.imageStorageIds??[]:[];
 if(args.imageIndex!==undefined){
  if(!Number.isSafeInteger(args.imageIndex)||args.imageIndex<0||args.imageIndex>=images.length)return null;
  const mediaUrl=await ctx.storage.getUrl(images[args.imageIndex]);
  return mediaUrl?{expiresAt:grant.expiresAt,mediaUrl,imageIndex:args.imageIndex}:null;
 }
 return {expiresAt:grant.expiresAt,...(grant.fields.includes("photos")?{photoCount:images.length}:{}),profile:project(owner,grant.fields)};
}});
