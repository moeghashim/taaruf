import {internalMutation,internalQuery} from './_generated/server';
import {v} from 'convex/values';
export const seed=internalMutation({args:{prefix:v.string()},handler:async(ctx,{prefix})=>{
 const now=Date.now();const event=await ctx.db.insert('events',{title:'Synthetic',eventCode:prefix,eventMonth:'2026-11',series:'1plus1_match',location:'Test',startsAt:now-3600000,endsAt:now-1800000,status:'completed',maleCapacity:10,femaleCapacity:10,interestSubmissionsEnabled:true,interestSubmissionClosesAt:now+3600000,createdAt:now,updatedAt:now});
 const people=[];for(const [i,gender] of ['male','female','male','female'].entries()){
 const id=await ctx.db.insert('registrations',{name:['Brother Alpha','Sister Private','Brother Beta','Other Sister'][i],publicApplicantNumber:100000+now+i,gender,age:30,maritalStatus:'single',education:'College',job:'Engineer',email:prefix+i+'@example.invalid',phone:'5550100',status:'approved',searchStatus:'active',profileCompletionStatus:'completed',createdAt:now});people.push(id);
 await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:prefix+'-'+i,createdAt:now,expiresAt:now+86400000});
 await ctx.db.insert('eventRegistrations',{eventId:event,registrationId:id,gender,registrationStatus:'approved',confirmationStatus:'confirmed',attendanceStatus:'attended',eligibilityStatus:'approved_member',createdAt:now,updatedAt:now});
 await ctx.db.insert('eventAttendees',{eventId:event,registrationId:id,addedAt:now});}
 return {event,people,prefix};}});
export const snapshot=internalQuery({args:{},handler:async ctx=>{const out={};for(const t of ['registrations','interests','matches','interestFlows','interestFlowEvents','privateDecisionNotes','femaleWorkflowDeliveries','femaleWorkflowOutbox','matchmakerNotifications','eventInterestWithdrawals'])out[t]=await ctx.db.query(t).collect();return out;}});
export const edit=internalMutation({args:{id:v.string(),patch:v.any()},handler:async(ctx,a)=>{await ctx.db.patch(a.id,a.patch);}});
export const session=internalMutation({args:{registrationId:v.id('registrations'),sessionHash:v.string()},handler:async(ctx,a)=>{await ctx.db.insert('applicantSessions',{...a,createdAt:Date.now(),expiresAt:Date.now()+86400000});}});
