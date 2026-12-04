import { mutation, query } from './_generated/server';
import { v } from 'convex/values';
export const seed = mutation({args:{},handler:async ctx=>{
 const ids=[];for(const n of ['a','b','c']) {const id=await ctx.db.insert('registrations',{name:'Synthetic '+n,email:n+'@example.invalid',age:30,gender:'male',maritalStatus:'single',education:'College',job:'Job',phone:'123',status:'approved',createdAt:Date.now(),paymentStatus:'paid',profileCompletionStatus:'completed'});ids.push(id);await ctx.db.insert('applicantSessions',{registrationId:id,sessionHash:n,createdAt:Date.now(),expiresAt:Date.now()+3600000});} return ids;
}});
export const patch = mutation({args:{table:v.string(),id:v.string(),patch:v.any()},handler:async(ctx,args)=>{await ctx.db.patch(args.id as any,args.patch);}});
export const clearField = mutation({args:{id:v.string(),field:v.string()},handler:async(ctx,args)=>{await ctx.db.patch(args.id as any,{[args.field]:undefined});}});
export const insert = mutation({args:{table:v.string(),data:v.any()},handler:async(ctx,args)=>ctx.db.insert(args.table as any,args.data)});
export const state = query({args:{},handler:async ctx=>({enrollments:await ctx.db.query('eventRegistrations').collect(),emails:await ctx.db.query('eventRegistrationEmails').collect(),receipts:await ctx.db.query('receiptDeliveries').collect(),sends:await ctx.db.query('eventSensitiveSends').collect(),jobs:await ctx.db.system.query('_scheduled_functions').collect()})});
