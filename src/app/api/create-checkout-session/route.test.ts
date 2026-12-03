// @vitest-environment node
import {NextRequest} from 'next/server';
import {beforeEach,afterEach,expect,test,vi} from 'vitest';
import {getFunctionName} from 'convex/server';
const mocks=vi.hoisted(()=>({query:vi.fn(),mutation:vi.fn(),create:vi.fn()}));
vi.mock('convex/browser',()=>({ConvexHttpClient:class{query=mocks.query;mutation=mocks.mutation;}}));
vi.mock('@/lib/stripe',()=>({getStripe:()=>({checkout:{sessions:{create:mocks.create}}})}));
vi.mock('@/lib/admin-server',()=>({getAdminSecret:()=> 'synthetic'}));
vi.mock('@/lib/photo-upload-server',()=>({getSignupUploadHash:async()=> 'synthetic-upload'}));
import {POST} from './route';
const body={name:'Synthetic',dateOfBirth:'1996-01-01',gender:'male',maritalStatus:'single',education:'College',job:'Synthetic',email:'new@example.invalid',phone:'5555555555',ethnicity:'Synthetic',prayerCommitment:'always_five',hijabResponse:'no',spouseRequirement1:'one',spouseRequirement2:'two',spouseRequirement3:'three',shareableBio:'Synthetic',photoSharingPermission:'yes',imageStorageIds:['synthetic']};
const request=()=>new NextRequest('https://example.invalid/api/create-checkout-session',{method:'POST',body:JSON.stringify(body)});
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('CONVEX_URL','https://example.invalid');mocks.query.mockResolvedValue(null);mocks.mutation.mockResolvedValue('synthetic-intent');mocks.create.mockResolvedValue({id:'cs_synthetic',url:'https://checkout.invalid'});});
afterEach(()=>vi.unstubAllEnvs());
test('fresh signup reserves before synthetic Stripe and binds create to intent',async()=>{
 expect((await POST(request())).status).toBe(200);
 expect(getFunctionName(mocks.mutation.mock.calls[0][0])).toBe('providerSendFence:reserveExternal');
 expect(mocks.mutation.mock.calls[0][1]).toMatchObject({family:'stripe-checkout',recipientEmails:[body.email],payloadHash:expect.stringMatching(/^[a-f0-9]{64}$/)});
 expect(mocks.mutation.mock.invocationCallOrder[0]).toBeLessThan(mocks.create.mock.invocationCallOrder[0]);
 expect(mocks.create.mock.calls[0][1]).toEqual({idempotencyKey:mocks.mutation.mock.calls[0][1].key});
 expect(mocks.mutation.mock.calls[1][1]).toMatchObject({checkoutIntentId:'synthetic-intent',stripeSessionId:'cs_synthetic'});
});
test('failed reservation never reaches Stripe',async()=>{
 mocks.mutation.mockRejectedValue(new Error('fenced'));expect((await POST(request())).status).toBe(500);expect(mocks.create).not.toHaveBeenCalled();
});
test('ambiguous provider failure never attempts registration or resolves intent',async()=>{
 mocks.create.mockRejectedValue(new Error('unknown outcome'));expect((await POST(request())).status).toBe(500);expect(mocks.mutation).toHaveBeenCalledTimes(1);
});
