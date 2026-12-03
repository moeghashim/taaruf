import { v } from 'convex/values';
import { hash } from 'fast-sha256';
import { mutation, internalMutation, type MutationCtx } from './guardedServer';
import { assertContactsNotRetired } from './registrationSecurity';
import { requireAdmin } from './adminAuthorization';
import type { Id } from './_generated/dataModel';
const digest = (value: string) => Array.from(hash(new TextEncoder().encode(value)), b => b.toString(16).padStart(2, '0')).join('');
const fields = {key:v.string(), family:v.string(), payloadHash:v.optional(v.string()), registrationIds:v.optional(v.array(v.id('registrations'))), recipientEmails:v.optional(v.array(v.string())), replaySafe:v.optional(v.boolean())};
type Args = {key:string;family:string;payloadHash?:string;registrationIds?:Id<'registrations'>[];recipientEmails?:string[];replaySafe?:boolean};
/** Durable unresolved dependency, not a lease. Family authorization is still required.
 * Replay requires identical body/key within provider's conservative 23h window. */
export async function reserve(ctx: MutationCtx, args: Args) {
 if (!args.key || args.key.length > 1024 || !args.family) throw Error('Invalid outbound execution key');
 if(args.payloadHash!==undefined && !/^[a-f0-9]{64}$/.test(args.payloadHash)) throw Error('Invalid payload digest');
 const ids = new Set(args.registrationIds ?? []);
 const match = async (id:Id<'matches'>) => { const m=await ctx.db.get(id); if(!m) throw Error('Missing counterpart provenance'); ids.add(m.maleRegistrationId); ids.add(m.femaleRegistrationId); };
 if(args.family==='approvalWelcomeNotice'||args.family==='profileRejectionNotice') {
  const table=args.family==='approvalWelcomeNotice'?'approvalWelcomeNotices':'profileRejectionNotices';
  const id=ctx.db.normalizeId(table,args.key.split('/').at(-1)!); const row=id?await ctx.db.get(id):null;
  if(!row) throw Error('Missing recipient provenance'); ids.add(row.registrationId);
 } else if(args.family==='contactReleaseEmail') {
  const row=await ctx.db.query('contactReleaseEmails').withIndex('by_key',q=>q.eq('key',args.key)).unique(); if(!row) throw Error('Missing recipient provenance'); ids.add(row.recipientId); await match(row.matchId);
 } else if(args.family==='femaleWorkflowDelivery') {
  const row=await ctx.db.query('femaleWorkflowDeliveries').withIndex('by_key',q=>q.eq('key',args.key)).unique(); const i=row?await ctx.db.get(row.interestId):null;
  if(!row||!i) throw Error('Missing counterpart provenance'); ids.add(row.recipientId); ids.add(i.fromRegistrationId); ids.add(i.toRegistrationId);
 } else if(args.family==='suggestionOptin') {
  const row=await ctx.db.query('suggestionDeliveries').withIndex('by_key',q=>q.eq('key',args.key)).unique(); const s=row?await ctx.db.get(row.suggestionId):null;
  if(!row||!s) throw Error('Missing counterpart provenance'); ids.add(row.recipientId); await match(s.matchId);
 }
 if(args.family==='stripe-checkout' && (!args.payloadHash || args.recipientEmails?.length!==1)) throw Error('Checkout requires recipient and payload proof');
 for(const email of args.recipientEmails??[]) {
  if(args.family==='stripe-checkout') await assertContactsNotRetired(ctx,email);
  const rows=await ctx.db.query('registrations').take(10001);
  if(rows.length>10000) throw Error('Recipient provenance scan exceeds bound');
  const matches=rows.filter(r=>r.email.trim().toLowerCase()===email.trim().toLowerCase());
  if(args.family==='stripe-checkout' && matches.length===0) continue;
  if(matches.length!==1) throw Error('Missing or ambiguous recipient provenance'); ids.add(matches[0]._id);
 }
 for(const id of ids) {
  const r=await ctx.db.get(id); const deleted=await ctx.db.query('deletedApplicants').withIndex('by_registrationId',q=>q.eq('registrationId',id)).first();
  if(!r||deleted||r.securityRetiredAt!==undefined||r.mergedIntoRegistrationId!==undefined) throw Error('Recipient or counterpart unavailable');
 }
 // Unattributed storage/legacy executions remain global unresolved dependencies.
 const freshStorageAuthority=args.family==='storage-upload'||args.family==='storage-copy';
 if(!ids.size && !freshStorageAuthority && args.family!=='stripe-checkout' && await ctx.db.query('deletedApplicants').first()) throw Error('Post-erasure unowned execution requires reconciliation');
 const key=args.family==='storage-copy' && /^profile-copy:[a-zA-Z0-9]+$/.test(args.key) ? args.key : args.family+':'+digest(args.key);
 const prior=await ctx.db.query('outboundExecutions').withIndex('by_key',q=>q.eq('key',key)).unique();
 const registrationIds=[...ids].sort();
 if(prior) {
  if(!args.replaySafe||!args.payloadHash||prior.payloadHash!==args.payloadHash||!prior.replaySafe||Date.now()-prior.createdAt>=23*3600000||JSON.stringify(prior.registrationIds)!==JSON.stringify(registrationIds)) throw Error('Outbound execution requires reconciliation; replay denied');
  return prior._id;
 }
 return ctx.db.insert('outboundExecutions',{key,family:args.family,state:'unresolved',createdAt:Date.now(),registrationIds,...(args.payloadHash?{payloadHash:args.payloadHash}:{}),replaySafe:!!args.replaySafe});
}
export const reserveInternal=internalMutation({args:fields,handler:reserve});
export const reserveExternal=mutation({args:{adminSecret:v.string(),...fields},handler:async(ctx,args)=>{requireAdmin(args.adminSecret);return reserve(ctx,args);}});
