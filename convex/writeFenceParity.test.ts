import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { afterEach, expect, test, vi } from 'vitest';
import schema from './schema';
import { modules } from './test.setup';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test('maintenance rejects public and internal writers and both reservation entry points', async () => {
 const t = convexTest(schema, modules);
 vi.stubEnv('ATTENDANCE_ADMIN_SECRET', 'fixture-admin');
 await t.run(ctx => ctx.db.insert('deletionMaintenance', {key:'global',activeJobId:'fixture-owner'}));
 for (const [name,args] of [
  ['settings:set',{key:'fixture',value:'changed'}],
  ['approvalWelcomeNotice:activate',{}],
  ['providerSendFence:reserveInternal',{key:'fixture',family:'synthetic'}],
  ['providerSendFence:reserveExternal',{adminSecret:'fixture-admin',key:'fixture',family:'synthetic'}],
 ] as const) await expect(t.mutation(makeFunctionReference<'mutation'>(name), args)).rejects.toThrow('writes are fenced');
 expect(await t.run(ctx => ctx.db.query('settings').collect())).toEqual([]);
 expect(await t.run(ctx => ctx.db.query('outboundExecutions').collect())).toEqual([]);
 expect((await t.run(ctx => ctx.db.query('deletionMaintenance').unique()))?.activeJobId).toBe('fixture-owner');
});

test.each(['approvalWelcomeNotice','profileRejectionNotice','contactReleaseEmail','femaleWorkflowDelivery'])(
 'maintenance stops %s drain before external transport', async family => {
  const t = convexTest(schema, modules);
  const transport = vi.fn(() => { throw new Error('Unexpected external effect'); });
  vi.stubGlobal('fetch', transport);
  await t.run(ctx => ctx.db.insert('deletionMaintenance', {key:'global',activeJobId:'fixture-owner'}));
  await expect(t.action(makeFunctionReference<'action'>(family + ':drain'), {})).rejects.toThrow('writes are fenced');
  expect(transport).not.toHaveBeenCalled();
  expect(await t.run(ctx => ctx.db.query('outboundExecutions').collect())).toEqual([]);
 });
