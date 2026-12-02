// @vitest-environment node
import { NextRequest } from "next/server";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const m = vi.hoisted(() => ({mutation:vi.fn(),query:vi.fn(),send:vi.fn()}));
vi.mock("@/lib/convex",()=>({getConvexClient:()=>({mutation:m.mutation,query:m.query})}));
vi.mock("@/lib/applicant-session",()=>({getApplicantSessionHash:async()=>"synthetic-session"}));
vi.mock("@/lib/email",()=>({sendFinalApprovalRequestedEmail:m.send,sendInboundInterestReceivedEmail:m.send}));
import { POST as interests } from "./applicant/interests/route";
import { POST as review } from "./applicant/female-review/route";
import { POST as matchmaker } from "./applicant/matchmaker/route";

beforeEach(()=>{vi.clearAllMocks();m.mutation.mockResolvedValue({});vi.stubEnv("ATTENDANCE_ADMIN_SECRET","synthetic-admin");});
afterEach(()=>vi.unstubAllEnvs());
const post=(body:object)=>new NextRequest("https://synthetic.invalid/api",{method:"POST",headers:{origin:"https://synthetic.invalid"},body:JSON.stringify(body)});
const actions = [
 {handler:interests,body:{action:"respond",interestId:"interest",decision:"decline"}},
 {handler:interests,body:{action:"final_approval",interestId:"interest",approved:false}},
 {handler:interests,body:{action:"pause_connection",interestId:"interest"}},
 {handler:interests,body:{action:"close_connection",interestId:"interest"}},
 {handler:review,body:{action:"respond",interestId:"interest",decision:"decline",reviewToken:"a".repeat(64)}},
 {handler:review,body:{action:"brother_final",interestId:"interest",approved:false}},
 {handler:review,body:{action:"confirm",interestId:"interest",confirmed:false}},
 {handler:matchmaker,body:{action:"followup",matchId:"match",status:"not_proceeding"}},
];
for(const {handler,body} of actions) test("HTTP requires a reason before mutation: "+JSON.stringify(body),async()=>{
 for(const decisionNote of [undefined,""," \n\t "]){
  const response=await handler(post({...body,decisionNote}));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({error:"A private reason is required"});
  expect(m.mutation).not.toHaveBeenCalled();
 }
 const response=await handler(post({...body,decisionNote:"  Private boundary reason  ",decisionRequestId:"synthetic-request-123"}));
 expect(response.status).toBe(200);
 expect(m.mutation).toHaveBeenCalledOnce();
 expect(m.mutation.mock.calls[0][1]).toMatchObject({sessionHash:"synthetic-session",decisionNote:"Private boundary reason",decisionRequestId:"synthetic-request-123"});
 expect(JSON.stringify(await response.json())).not.toContain("Private boundary reason");
 expect(m.send).not.toHaveBeenCalled();
});

for(const [handler,body,fn,args] of [
 [interests,{action:"withdraw",interestId:"interest"},"applicantInterests:withdrawOutbound",{interestId:"interest"}],
 [matchmaker,{action:"withdraw",matchId:"match"},"matchmakerMatching:withdraw",{matchId:"match"}],
] as const) test("HTTP withdrawal carries no private reason: "+fn,async()=>{
 expect((await handler(post(body))).status).toBe(200);
 expect(m.mutation).toHaveBeenCalledOnce();
 expect(getFunctionName(m.mutation.mock.calls[0][0])).toBe(fn);
 expect(m.mutation.mock.calls[0][1]).toEqual({sessionHash:"synthetic-session",...args});
 expect(m.send).not.toHaveBeenCalled();
});

test("regular withdrawal drops unsolicited private-note fields",async()=>{
 expect((await interests(post({action:"withdraw",interestId:"interest",decisionNote:"Unsolicited private text",decisionRequestId:"invalid"}))).status).toBe(200);
 expect(m.mutation.mock.calls[0][1]).toEqual({sessionHash:"synthetic-session",interestId:"interest"});
});
test("matchmaker withdrawal rejects private-note fields",async()=>{
 expect((await matchmaker(post({action:"withdraw",matchId:"match",decisionNote:"Unsolicited private text"}))).status).toBe(400);
 expect(m.mutation).not.toHaveBeenCalled();
});
