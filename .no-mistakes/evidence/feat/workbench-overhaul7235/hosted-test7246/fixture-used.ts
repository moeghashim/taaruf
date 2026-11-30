import { internalMutation, internalQuery } from './_generated/server';
function isolated() { if (process.env.CONVEX_CLOUD_URL !== 'https://woozy-viper-313.convex.cloud') throw Error('Synthetic deployment only'); }
export const seed = internalMutation({args:{},handler:async ctx=>{
 isolated(); if(await ctx.db.query('registrations').first() || await ctx.db.query('events').first())throw Error('Must be empty');
 const now=Date.now(); const eventBase={eventMonth:'2026-11',series:'synthetic',location:'Synthetic',startsAt:now-86400000,endsAt:now-3600000,status:'completed' as const,maleCapacity:50,femaleCapacity:50,createdAt:now,updatedAt:now};
 const event=await ctx.db.insert('events',{...eventBase,title:'Synthetic Workbench A',eventCode:'synthetic7235a'});
 const eventB=await ctx.db.insert('events',{...eventBase,title:'Synthetic Workbench B',eventCode:'synthetic7235b'});
 const ids:any={event,eventB}; let num=0;
 for(const kind of ['close','female','legacy','pending','consent','terminal','decline','blocked','stage']){
  const base={age:30,maritalStatus:'single',education:'College',job:'Synthetic engineer',phone:'5550100',status:'approved' as const,paymentStatus:'paid' as const,amountPaid:2500,createdAt:now};
  const male=await ctx.db.insert('registrations',{...base,name:'Synthetic Brother '+kind,gender:'male',email:kind+'-brother@example.invalid',publicApplicantNumber:++num});
  const sister=await ctx.db.insert('registrations',{...base,name:'Synthetic Sister '+kind,gender:'female',email:kind+'-sister@example.invalid',publicApplicantNumber:++num});
  const female=kind==='female'||kind==='stage'; const fromRegistrationId=female?sister:male,toRegistrationId=female?male:sister;
  const linked=['legacy','pending','consent','terminal','decline','blocked'].includes(kind);
  const interest=await ctx.db.insert('interests',{fromRegistrationId,toRegistrationId,eventId:kind==='pending'?eventB:event,source:'platform_submission',status:linked?'converted_to_match':'new',visibility:female?'internal_only':'admin_actionable',senderPhotoConsent:'no',...(female?{femaleWorkflow:{state:'private_documented' as const}}:{}),createdAt:now,updatedAt:now});
  const flow=await ctx.db.insert('interestFlows',{interestId:interest,fromRegistrationId,toRegistrationId,flowStatus:kind==='legacy'?'contact_shared':linked?'awaiting_final_approvals':'awaiting_inbound_response',recipientDecision:linked?'accepted':'pending',requesterFinalApproval:linked?'approved':'pending',recipientFinalApproval:kind==='consent'?'pending':linked?'approved':'pending',photoDecision:'pending',...(kind==='legacy'?{contactSharedAt:now}:{}),createdAt:now,updatedAt:now});
  let match;
  if(linked){match=await ctx.db.insert('matches',{maleRegistrationId:male,femaleRegistrationId:sister,interestId:interest,interestType:'mutual_interest',status:kind==='legacy'?'contact_shared':kind==='terminal'?'closed':'reviewing',...(kind==='legacy'?{}:{contactGate:'pending_admin_approval' as const}),createdAt:now,updatedAt:now});await ctx.db.patch(interest,{matchId:match});}
  await ctx.db.insert('eventInterestWithdrawals',{registrationId:fromRegistrationId,eventId:event,count:2,updatedAt:now});
  const session='synthetic7235-'+kind;await ctx.db.insert('applicantSessions',{registrationId:male,sessionHash:session,createdAt:now,expiresAt:now+86400000});
  if(kind==='blocked'){const other=await ctx.db.insert('matches',{maleRegistrationId:male,femaleRegistrationId:sister,interestType:'admin_suggested',status:'contact_shared',contactGate:'contacts_released',createdAt:now,updatedAt:now});await ctx.db.patch(male,{activeMatchId:other});}
  ids[kind]={male,sister,interest,flow,match,session};
 }
 ids.draft=await ctx.db.insert('matches',{maleRegistrationId:ids.close.male,femaleRegistrationId:ids.close.sister,interestType:'admin_suggested',status:'new',createdAt:now,updatedAt:now});
 return ids;
}});
export const snapshot=internalQuery({args:{},handler:async ctx=>{isolated();const out:any={};for(const table of ['registrations','events','interests','interestFlows','interestFlowEvents','matches','eventInterestWithdrawals','profileShares','femaleWorkflowDeliveries'] as const){out[table]=await ctx.db.query(table).take(200);}return out;}});
