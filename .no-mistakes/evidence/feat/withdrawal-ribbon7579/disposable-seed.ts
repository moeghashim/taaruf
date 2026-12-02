import { mutation, query } from './_generated/server';
import { v } from 'convex/values';
export const seed = mutation({ args: { gender: v.union(v.literal('male'),v.literal('female')), tokenHash: v.string() }, handler: async (ctx,args) => {
 for(const e of await ctx.db.query('events').collect()) await ctx.db.patch(e._id,{interestSubmissionsEnabled:false});
 const now=Date.now();
 const event=await ctx.db.insert('events',{title:'Disposable ribbon event', eventCode:'gate-'+now,eventMonth:'2026-12',series:'1plus1_match',location:'Synthetic',startsAt:now-2000,endsAt:now-1000,status:'completed',maleCapacity:60,femaleCapacity:60,createdAt:now,updatedAt:now,interestSubmissionsEnabled:true});
 const people=[];
 for(let i=0;i<6;i++) {
 const gender=i===0?args.gender:args.gender==='male'?'female':'male';
 const id=await ctx.db.insert('registrations',{name:'Synthetic Ribbon '+i,publicApplicantNumber:now*10+i,gender,age:30,maritalStatus:'single',education:'College',job:'Engineer',email:now+'-'+i+'@example.test',phone:'555',status:'approved',searchStatus:'active',paymentStatus:'paid',profileCompletionStatus:'completed',createdAt:now}); people.push(id);
 await ctx.db.insert('eventRegistrations',{eventId:event,registrationId:id,gender,registrationStatus:'approved',confirmationStatus:'confirmed',attendanceStatus:'attended',eligibilityStatus:'approved_member',createdAt:now,updatedAt:now});
 }
 await ctx.db.insert('applicantSessions',{registrationId:people[0],sessionHash:args.tokenHash,expiresAt:now+86400000,createdAt:now});
 return {event,people,base:now*10};
}});
export const change = mutation({args:{event:v.id('events'),enabled:v.boolean()},handler:async(ctx,args)=>ctx.db.patch(args.event,{interestSubmissionsEnabled:args.enabled})});
export const inspect = query({args:{owner:v.id('registrations')},handler:async(ctx,args)=>({interests:await ctx.db.query('interests').withIndex('by_fromRegistrationId',q=>q.eq('fromRegistrationId',args.owner)).collect(),counters:await ctx.db.query('eventInterestWithdrawals').withIndex('by_registrationId_and_eventId',q=>q.eq('registrationId',args.owner)).collect(),notes:await ctx.db.query('privateDecisionNotes').collect()})});
