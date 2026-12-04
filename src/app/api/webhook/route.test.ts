// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
const mocks=vi.hoisted(()=>({mutation:vi.fn(),receipt:vi.fn(),constructEvent:vi.fn()}));
vi.mock("convex/browser",()=>({ConvexHttpClient:class {mutation=mocks.mutation;}}));
vi.mock("@/lib/stripe",()=>({getStripe:()=>({webhooks:{constructEvent:mocks.constructEvent}})}));
vi.mock("@/lib/event-registration-receipt",()=>({sendCheckoutReceipt:mocks.receipt}));
vi.mock("@/lib/admin-server",()=>({getAdminSecret:()=>"synthetic"}));
import {POST} from "./route";
const request=()=>new NextRequest("https://synthetic.invalid/api/webhook",{method:"POST",headers:{"stripe-signature":"synthetic"},body:"synthetic"});
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("STRIPE_WEBHOOK_SECRET","synthetic");vi.stubEnv("CONVEX_URL","http://127.0.0.1:9999");mocks.receipt.mockResolvedValue({});});
afterEach(()=>vi.unstubAllEnvs());
for(const type of ["checkout.session.expired","checkout.session.completed"]) test(type+" is retriable during deletion maintenance",async()=>{
 mocks.constructEvent.mockReturnValue({id:"evt_synthetic",type,data:{object:{id:"cs_synthetic",amount_total:1000}}});
 mocks.mutation.mockRejectedValue(new Error("Deletion maintenance: writes are fenced"));
 expect((await POST(request())).status).toBe(500);
 expect(mocks.receipt).not.toHaveBeenCalled();
});
test("verified expiration carries durable event id and is acknowledged only after transaction",async()=>{
 mocks.constructEvent.mockReturnValue({id:"evt_synthetic",type:"checkout.session.expired",data:{object:{id:"cs_synthetic"}}});
 mocks.mutation.mockResolvedValue(null);
 expect((await POST(request())).status).toBe(200);
 expect(mocks.mutation.mock.calls[0][1]).toEqual({adminSecret:"synthetic",stripeSessionId:"cs_synthetic",webhookEventId:"evt_synthetic",paymentStatus:"failed"});
 expect(mocks.receipt).not.toHaveBeenCalled();
});
