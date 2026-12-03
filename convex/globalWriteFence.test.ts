/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
const modules = import.meta.glob('./**/*.ts');
const reserve = makeFunctionReference<'mutation'>('providerSendFence:reserveInternal');
test('global fence blocks public, internal and provider writers before their handlers', async () => {
 const t = convexTest(schema, modules);
 await t.run(ctx => ctx.db.insert('deletionMaintenance', {key:'global', activeJobId:''}));
 for (const [name,args] of [['settings.set',{key:'x',value:'y'}], ['providerSendFence:reserveInternal',{key:'k',family:'test'}]] as const) {
  await expect(t.mutation(makeFunctionReference<'mutation'>(name.replace('.', ':')),args)).rejects.toThrow('writes are fenced');
 }
 expect(await t.run(ctx => ctx.db.query('outboundExecutions').collect())).toEqual([]);
});
test('reservations survive ambiguity forever and reject duplicate attempts', async () => {
 const t = convexTest(schema, modules);
 await t.mutation(reserve,{key:'synthetic-key',family:'synthetic'});
 await expect(t.mutation(reserve,{key:'synthetic-key',family:'synthetic'})).rejects.toThrow('reconciliation');
 const rows=await t.run(ctx=>ctx.db.query('outboundExecutions').collect());
 expect(rows).toHaveLength(1); expect(rows[0].state).toBe('unresolved');
});
test('post-erasure queued sender is disabled without guessing payload ownership',async()=>{
 const t=convexTest(schema,modules);
 const registrationId=await t.run(ctx=>ctx.db.insert('registrations',{name:'Synthetic',email:'synthetic@example.invalid',phone:'555',age:30,gender:'male',maritalStatus:'single',education:'bachelor',job:'private',status:'pending',createdAt:1}));
 await t.run(ctx=>ctx.db.insert('deletedApplicants',{registrationId, feeStatus:'unknown',fingerprint:'synthetic',confirmation:'synthetic'}));
 await expect(t.mutation(reserve,{key:'new',family:'synthetic'})).rejects.toThrow('Post-erasure');
});
test('webhook duplicate is atomic and late callbacks cannot resurrect after erasure',async()=>{
 const { vi }=await import('vitest');
 vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic-admin');
 try {
  const t=convexTest(schema,modules);
  const id=await t.run(ctx=>ctx.db.insert('registrations',{name:'Synthetic',email:'synthetic@example.invalid',phone:'555',age:30,gender:'male',maritalStatus:'single',education:'bachelor',job:'private',status:'pending',createdAt:1,stripeSessionId:'synthetic-session'}));
  const ref=makeFunctionReference<'mutation'>('registrations:updatePaymentStatus');
  const args={adminSecret:'synthetic-admin',stripeSessionId:'synthetic-session',webhookEventId:'synthetic-event',paymentStatus:'paid',amountPaid:1000};
  await t.mutation(ref,args);
  await t.mutation(ref,args);
  await expect(t.mutation(ref,{...args,amountPaid:9999})).rejects.toThrow("payload mismatch");
  expect((await t.run(ctx=>ctx.db.get(id)))?.amountPaid).toBe(1000);
  expect(await t.run(ctx=>ctx.db.query('webhookReceipts').collect())).toHaveLength(1);
  await t.run(async ctx=>{await ctx.db.delete(id);await ctx.db.insert('deletedApplicants',{registrationId:id,feeStatus:'unknown',fingerprint:'synthetic',confirmation:'synthetic'});});
  await expect(t.mutation(ref,args)).rejects.toThrow('Post-erasure');
  expect(await t.run(ctx=>ctx.db.get(id))).toBeNull();
 } finally {vi.unstubAllEnvs();}
});
