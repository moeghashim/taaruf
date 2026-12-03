import { createHash } from 'node:crypto';
import { makeFunctionReference } from 'convex/server';
import { getConvexClient } from './convex';
import { getAdminSecret } from './admin-server';
import type { Id } from '../../convex/_generated/dataModel';
/** Caller must supply the exact provider body, not mutable delivery bookkeeping.
 * Explicit IDs cover every person represented in that body (including counterpart).
 * The provider must receive the same key before replaySafe may be true. */
export async function reserveProviderSend(family: string, payload: unknown, key?: string, registrationIds?: Id<'registrations'>[]) {
 const payloadHash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
 const body=payload as {to?:string|string[];email?:string};
 const recipientEmails=registrationIds ? undefined : typeof body.to==='string'?[body.to]:body.to??(body.email?[body.email]:undefined);
 await getConvexClient().mutation(makeFunctionReference<'mutation'>('providerSendFence:reserveExternal'), {adminSecret:getAdminSecret(),family,key:key??payloadHash,payloadHash,replaySafe:!!key,...(registrationIds?{registrationIds}:{}),...(recipientEmails?{recipientEmails}:{})});
}
