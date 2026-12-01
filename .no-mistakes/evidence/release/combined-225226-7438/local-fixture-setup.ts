// Disposable local-only fixture setup and state inspection. Removed after testing.
import { internalMutation, internalQuery } from './_generated/server';
import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
export const seed = internalMutation({args:{},handler:async ctx=>{
 const ids:Record<string,string>={};
 for(const status of ['approved','rejected'] as const) for(const state of ['pending','sending','accepted'] as const){
  const key=status+'-'+state;
  const id=await ctx.db.insert('registrations',{name:'Synthetic '+key,email:key+'@example.invalid',age:30,gender:'male',maritalStatus:'single',education:'College',job:'Engineer',phone:'000',status,publicApplicantNumber:9000+Object.keys(ids).length,adminNotes:'Preserve notes',paymentStatus:'paid',stripeSessionId:'synthetic-session-'+key,createdAt:1});ids[key]=id;
  const common={registrationId:id,email:key+'@example.invalid',state,attempts:state==='pending'?0:1,notBefore:1,nextAttemptAt:9999999999999,createdAt:1,updatedAt:1,...(state!=='pending'?{firstAttemptAt:2,payload:{from:'synthetic@example.invalid',to:[key+'@example.invalid'],subject:'Synthetic',text:'Synthetic'},...(state==='accepted'?{providerId:'synthetic-receipt'}:{})}:{})};
  if(status==='approved') await ctx.db.insert('approvalWelcomeNotices',{...common,...(common.payload?{payload:{...common.payload,reply_to:'synthetic@example.invalid'}}:{})});
  else await ctx.db.insert('profileRejectionNotices',common);
 }
 for(const field of ['archivedAt','securityRetiredAt'] as const){for(const status of ['pending','rejected'] as const){ids[field+'-'+status]=await ctx.db.insert('registrations',{name:'Synthetic locked',email:field+status+'@example.invalid',age:30,gender:'male',maritalStatus:'single',education:'College',job:'Engineer',phone:'000',status,[field]:0,createdAt:1});}}
 ids.legacy=await ctx.db.insert('registrations',{name:'Synthetic legacy',email:'legacy@example.invalid',age:30,gender:'female',maritalStatus:'single',education:'College',job:'Engineer',phone:'000',status:'pending',profileAccessToken:'synthetic-legacy-token',createdAt:1});
 const matchId=await ctx.db.insert('matches',{maleRegistrationId:ids['approved-pending'] as Id<'registrations'>,femaleRegistrationId:ids.legacy as Id<'registrations'>,interestType:'admin_suggested',status:'new',contactGate:'contacts_released',adminReleasedAt:1,adminNotes:'History preserved',createdAt:1,updatedAt:1});
 await ctx.db.insert('profileShares',{matchId,ownerRegistrationId:ids['approved-pending'] as Id<'registrations'>,recipientRegistrationId:ids.legacy as Id<'registrations'>,includeImages:false,status:'shared',shareToken:'synthetic-shared-history',createdAt:1,updatedAt:1});
 await ctx.db.insert('applicantSessions',{registrationId:ids.legacy as Id<'registrations'>,sessionHash:'synthetic-legacy-session',createdAt:Date.now(),expiresAt:Date.now()+86400000});
 return ids;
}});
export const snapshot=internalQuery({args:{},handler:async ctx=>({matches:await ctx.db.query('matches').collect(),shares:await ctx.db.query('profileShares').collect(),registrations:await ctx.db.query('registrations').collect(),birthdays:await ctx.db.query('registrationBirthdays').collect(),settings:await ctx.db.query('settings').collect(),audits:await ctx.db.query('adminApplicationStatusAudits').collect(),rejections:await ctx.db.query('profileRejectionNotices').collect(),welcomes:await ctx.db.query('approvalWelcomeNotices').collect()})});
