/// <reference types="vite/client" />
import {convexTest} from 'convex-test';
import {expect,test,vi} from 'vitest';
import {makeFunctionReference} from 'convex/server';
import schema from './schema';
const modules=import.meta.glob('./**/*.ts');
const reserve=makeFunctionReference<'mutation'>('providerSendFence:reserveInternal');
const person={name:'Synthetic',email:'synthetic@example.invalid',phone:'555',age:30,gender:'male' as const,maritalStatus:'single',education:'bachelor',job:'private',status:'pending' as const,createdAt:1};
test('immutable provider-key replay survives ambiguity, changed bytes and expired dedupe never replay',async()=>{
 const t=convexTest(schema,modules);const id=await t.run(ctx=>ctx.db.insert('registrations',person));
 const args={key:'opaque-provider-key',family:'synthetic',registrationIds:[id],payloadHash:'a'.repeat(64),replaySafe:true};
 const reservation=await t.mutation(reserve,args);expect(await t.mutation(reserve,args)).toBe(reservation);
 await expect(t.mutation(reserve,{...args,payloadHash:'b'.repeat(64)})).rejects.toThrow('reconciliation');
 await t.run(ctx=>ctx.db.patch(reservation,{createdAt:Date.now()-23*3600000}));
 await expect(t.mutation(reserve,args)).rejects.toThrow('reconciliation');
 expect(await t.run(ctx=>ctx.db.get(reservation))).toMatchObject({state:'unresolved',registrationIds:[id]});
});
test('unrelated erasure does not disable owned sends; missing recipient or counterpart blocks stale payload',async()=>{
 const t=convexTest(schema,modules);const [a,b]=await t.run(async ctx=>[await ctx.db.insert('registrations',person),await ctx.db.insert('registrations',{...person,email:'other@example.invalid'})]);
 await t.run(async ctx=>{await ctx.db.delete(a);await ctx.db.insert('deletedApplicants',{registrationId:a,feeStatus:'unknown',fingerprint:'x',confirmation:'x'});});
 await expect(t.mutation(reserve,{key:'safe',family:'synthetic',registrationIds:[b]})).resolves.toBeTruthy();
 await expect(t.mutation(reserve,{key:'stale',family:'synthetic',registrationIds:[a,b]})).rejects.toThrow('unavailable');
 await expect(t.mutation(reserve,{key:'unowned',family:'synthetic'})).rejects.toThrow('Post-erasure');
});
test('legacy direct URL authority is retired in favor of server-only upload',async()=>{
 vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic-admin');try{
 const t=convexTest(schema,modules);
 await expect(t.mutation(makeFunctionReference<'mutation'>('registrations:generateImageUploadUrl'),{adminSecret:'synthetic-admin'})).rejects.toThrow('Direct upload URLs retired');
 expect(await t.run(ctx=>ctx.db.query('outboundExecutions').collect())).toEqual([]);
 }finally{vi.unstubAllEnvs();}
});
test('unrelated erasure does not disable a proven payment callback',async()=>{
 vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic-admin');try{
 const t=convexTest(schema,modules);const [a,b]=await t.run(async ctx=>[await ctx.db.insert('registrations',person),await ctx.db.insert('registrations',{...person,email:'other@example.invalid',stripeSessionId:'new-session'})]);
 await t.run(async ctx=>{await ctx.db.delete(a);await ctx.db.insert('deletedApplicants',{registrationId:a,feeStatus:'unknown',fingerprint:'x',confirmation:'x'});});
 await t.mutation(makeFunctionReference<'mutation'>('registrations:updatePaymentStatus'),{adminSecret:'synthetic-admin',stripeSessionId:'new-session',paymentStatus:'paid',webhookEventId:'new-event'});
 expect((await t.run(ctx=>ctx.db.get(b)))?.paymentStatus).toBe('paid');
 }finally{vi.unstubAllEnvs();}
});
