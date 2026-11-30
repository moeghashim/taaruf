import {internalMutation,internalQuery} from './_generated/server';
export const seed=internalMutation({args:{},handler:async ctx=>{
 const now=Date.now(), out:Record<string,unknown>={};
 const event=await ctx.db.insert('events',{title:'Runtime 7235 synthetic',eventCode:'runtime7235',eventMonth:'2099-01',series:'test',location:'Synthetic',startsAt:now+86400000,endsAt:now+90000000,status:'scheduled',maleCapacity:30,femaleCapacity:30,createdAt:now,updatedAt:now});
 for(const mode of ['close','female','legacy','pending','consent','terminal','decline','blocked','stage']){
 const base={age:30,maritalStatus:'single',education:'College',job:'Synthetic',phone:'0000000000',status:'approved' as const,paymentStatus:'paid' as const,amountPaid:2500,createdAt:now};
 const male=await ctx.db.insert('registrations',{...base,name:'Runtime Brother '+mode,email:'runtime-b-'+mode+'@example.invalid',gender:'male'});
 const female=await ctx.db.insert('registrations',{...base,name:'Runtime Sister '+mode,email:'runtime-s-'+mode+'@example.invalid',gender:'female'});
 const sisterFirst=mode==='female'; const from=sisterFirst?female:male,to=sisterFirst?male:female;
 const interest=await ctx.db.insert('interests',{fromRegistrationId:from,toRegistrationId:to,eventId:event,status:mode==='terminal'?'declined':'new',source:'admin_entered',visibility:'internal_only',createdAt:now,updatedAt:now});
 const flow=await ctx.db.insert('interestFlows',{interestId:interest,fromRegistrationId:from,toRegistrationId:to,flowStatus:mode==='terminal'?'declined':'awaiting_final_approvals',recipientDecision:'accepted',requesterFinalApproval:['consent','female'].includes(mode)?'pending':'approved',recipientFinalApproval:['consent','female'].includes(mode)?'pending':'approved',photoDecision:'pending',...(mode==='legacy'?{contactSharedAt:now+1}:{}),createdAt:now,updatedAt:now});
 await ctx.db.insert('eventInterestWithdrawals',{registrationId:from,eventId:event,count:2,updatedAt:now});
 let match;
 if(!['close','female','terminal'].includes(mode)){
 match=await ctx.db.insert('matches',{maleRegistrationId:male,femaleRegistrationId:female,interestId:interest,interestType:'mutual_interest',status:mode==='legacy'?'contact_shared':'reviewing',...(mode==='legacy'?{}:{contactGate:'pending_admin_approval' as const}),createdAt:now,updatedAt:now});
 await ctx.db.patch(interest,{matchId:match,status:'converted_to_match'});
 if(mode==='blocked'){const other=await ctx.db.insert('matches',{maleRegistrationId:male,femaleRegistrationId:female,interestType:'admin_suggested',status:'contact_shared',contactGate:'contacts_released',createdAt:now,updatedAt:now});await ctx.db.patch(male,{activeMatchId:other});}
 }
 out[mode]={male,female,interest,flow,...(match?{match}:{})};
 }
 return out;
}});
export const snapshot=internalQuery({args:{},handler:async ctx=>{
 const result:Record<string,unknown>={};
 for(const table of ['registrations','interests','interestFlows','interestFlowEvents','matches','eventInterestWithdrawals','eventRegistrations','profileShares','contactReleaseEmails','femaleWorkflowDeliveries'] as const)result[table]=await ctx.db.query(table).collect();
 return result;
}});
export const bulk=internalMutation({args:{},handler:async ctx=>{
 const now=Date.now(),people=await ctx.db.query('registrations').collect();
 const male=people.find(p=>p.name==='Synthetic Brother stage')!,female=people.find(p=>p.name==='Synthetic Sister stage')!;
 const event=await ctx.db.insert('events',{title:'Large synthetic history 7235',eventCode:'bulk7235',eventMonth:'2099-02',series:'test',location:'Synthetic',startsAt:now,endsAt:now+1000,status:'completed',maleCapacity:10,femaleCapacity:10,createdAt:now,updatedAt:now});
 let first,last;
 for(let n=0;n<1005;n++){const id=await ctx.db.insert('interests',{fromRegistrationId:male._id,toRegistrationId:female._id,eventId:event,status:'closed',source:'admin_entered',visibility:'internal_only',createdAt:now+n,updatedAt:now});first??=id;last=id;}
 return {event,first,last,inserted:1005};
}});
