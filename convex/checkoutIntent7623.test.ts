/// <reference types="vite/client" />
import {convexTest} from 'convex-test';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {makeFunctionReference} from 'convex/server';
import schema from './schema';
import {providerPayloadHash} from './providerPayloadHash';
const modules=import.meta.glob('./**/*.ts');
const reserve=makeFunctionReference<'mutation'>('providerSendFence:reserveInternal');
const create=makeFunctionReference<'mutation'>('registrations:create');
const payment=makeFunctionReference<'mutation'>('registrations:updatePaymentStatus');
const payload={name:'Synthetic',email:'new@example.invalid',phone:'5555555555',age:30,gender:'male',maritalStatus:'single',education:'College',job:'Synthetic'};
const digest=(p:object)=>providerPayloadHash(Object.fromEntries(Object.entries(p).sort(([a],[b])=>a.localeCompare(b))));
beforeEach(()=>vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic'));
afterEach(()=>vi.unstubAllEnvs());
async function intent(t:ReturnType<typeof convexTest>,key='attempt') {return t.mutation(reserve,{key,family:'stripe-checkout',payloadHash:digest(payload),recipientEmails:[payload.email]});}
test('new signup after unrelated erasure reserves no PII; atomic completion resolves and exact retry dedupes',async()=>{
 const t=convexTest(schema,modules);
 await t.run(async ctx=>{const id=await ctx.db.insert('registrations',{...payload,gender:'male',status:'pending',createdAt:1});await ctx.db.delete(id);await ctx.db.insert('deletedApplicants',{registrationId:id,feeStatus:'unknown',fingerprint:'synthetic',confirmation:'synthetic'});});
 const checkoutIntentId=await intent(t);
 const pending=await t.run(ctx=>ctx.db.get(checkoutIntentId));
 expect(pending).toMatchObject({state:'unresolved',registrationIds:[]});
 expect(JSON.stringify(pending)).not.toContain(payload.email);
 const args={...payload,adminSecret:'synthetic',stripeSessionId:'cs_synthetic',checkoutIntentId};
 const id=await t.mutation(create,args);
 expect(await t.run(ctx=>ctx.db.get(checkoutIntentId))).toBeNull();
 expect(await t.mutation(create,args)).toBe(id);
 await expect(t.mutation(create,{...args,name:'Changed'})).rejects.toThrow('mismatch');
 await expect(t.mutation(create,{...args,stripeSessionId:'cs_changed'})).rejects.toThrow('unavailable');
 await t.run(async ctx=>{await ctx.db.delete(id);for(const link of await ctx.db.query('checkoutLinks').collect()) await ctx.db.delete(link._id);});
 await expect(t.mutation(create,args)).rejects.toThrow('unavailable');
 expect(await t.run(ctx=>ctx.db.query('registrations').collect())).toHaveLength(0);
});
test('unknown outcomes never expire and do not disable new signup; legacy create proof fails closed',async()=>{
 const t=convexTest(schema,modules);const id=await intent(t);
 await t.run(ctx=>ctx.db.patch(id,{createdAt:1}));
 expect(await intent(t,'another')).toBeTruthy();
 await expect(t.mutation(create,{...payload,adminSecret:'synthetic',stripeSessionId:'legacy'})).rejects.toThrow('proof required');
 expect(await t.run(ctx=>ctx.db.get(id))).toMatchObject({state:'unresolved'});
});
test('retired identity cannot reserve checkout',async()=>{
 const t=convexTest(schema,modules);await t.run(ctx=>ctx.db.insert('registrations',{...payload,gender:'male',status:'pending',createdAt:1,securityRetiredAt:2}));
 await expect(intent(t)).rejects.toThrow('retired');
});
test('webhook dedupe binds session, status and amount; legacy and retired replay fail closed',async()=>{
 const t=convexTest(schema,modules);const id=await t.run(ctx=>ctx.db.insert('registrations',{...payload,gender:'male',status:'pending',createdAt:1,stripeSessionId:'cs_synthetic'}));
 const args={adminSecret:'synthetic',stripeSessionId:'cs_synthetic',paymentStatus:'paid',amountPaid:1000,webhookEventId:'evt_synthetic'};
 expect(await t.mutation(payment,args)).toBe(id);expect(await t.mutation(payment,args)).toBe(id);
 for(const change of [{stripeSessionId:'different'},{paymentStatus:'failed'},{amountPaid:0},{amountPaid:undefined}]) await expect(t.mutation(payment,{...args,...change})).rejects.toThrow('payload mismatch');
 await t.run(ctx=>ctx.db.insert('webhookReceipts',{key:'legacy',registrationId:id,createdAt:1}));
 await expect(t.mutation(payment,{...args,webhookEventId:'legacy'})).rejects.toThrow('legacy proof');
 await t.run(ctx=>ctx.db.patch(id,{securityRetiredAt:2}));
 await expect(t.mutation(payment,args)).rejects.toThrow('retired');
});
