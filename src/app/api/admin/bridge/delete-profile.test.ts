// @vitest-environment node
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import schema from '../../../../../convex/schema';
import { modules } from '../../../../../convex/test.setup';
import { ARCHIVED_PROFILE_DELETE_CODE } from '@/lib/admin-delete-policy';
const { mutation } = vi.hoisted(() => ({ mutation: vi.fn() }));
vi.mock('@/lib/convex', () => ({ getConvexClient: () => ({ mutation }) }));
import { POST } from './route';
const token = crypto.createHash('sha256').update('passwordsalt').digest('hex');
function request(id: string, cookie = token, origin = 'https://local.invalid', name = 'registrations.deleteRegistration') {
 return new NextRequest('https://local.invalid/api/admin/bridge', {method:'POST',headers:{cookie:'admin_token='+cookie,origin},body:JSON.stringify({kind:'mutation',name,args:{id}})});
}
beforeEach(() => {vi.stubEnv('ADMIN_PASSWORD','password');vi.stubEnv('ADMIN_TOKEN_SALT','salt');vi.stubEnv('ATTENDANCE_ADMIN_SECRET','synthetic-secret');mutation.mockReset();});
afterEach(() => vi.unstubAllEnvs());
test('real synthetic archived mutation through authenticated bridge retains profile, birthday, receipts and high-water mark', async () => {
 const t = convexTest(schema, modules);
 mutation.mockImplementation((ref,args) => t.mutation(ref,args));
 const id = await t.run(async ctx => {
  const id = await ctx.db.insert('registrations',{name:'Synthetic',email:'delete@example.invalid',gender:'male',age:30,maritalStatus:'single',education:'College',job:'Test',phone:'0',status:'approved',createdAt:1,archivedAt:1,publicApplicantNumber:900});
  await ctx.db.insert('registrationBirthdays',{registrationId:id,dateOfBirth:'1996-01-01'});
  await ctx.db.insert('settings',{key:'publicApplicantNumberHighWaterMark',value:'900'});
  await ctx.db.insert('checkoutLinks',{registrationId:id,stripeSessionId:'synthetic-receipt',createdAt:1});
  return id;
 });
 const snapshot = () => t.run(async ctx => ({profile:await ctx.db.get(id),birthdays:await ctx.db.query('registrationBirthdays').collect(),receipts:await ctx.db.query('checkoutLinks').collect(),settings:await ctx.db.query('settings').collect()}));
 const before = await snapshot();
 const response = await POST(request(id));
 expect(response.status).toBe(409);
 expect(await response.json()).toEqual({code:ARCHIVED_PROFILE_DELETE_CODE});
 expect(await snapshot()).toEqual(before);
 expect(mutation.mock.calls[0][1]).toEqual({id,adminSecret:'synthetic-secret'});
});
test('delete cannot bypass admin session or origin',async()=>{
 expect((await POST(request('synthetic',''))).status).toBe(401);
 expect((await POST(request('synthetic',token,'https://foreign.invalid'))).status).toBe(403);
 expect(mutation).not.toHaveBeenCalled();
});
test('unknown backend errors stay redacted',async()=>{
 mutation.mockRejectedValue(new Error('Unauthorized synthetic-secret'));
 const response=await POST(request('synthetic'));expect(response.status).toBe(400);expect(await response.text()).not.toContain('synthetic-secret');
});
