import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
const { mutation, query, session } = vi.hoisted(() => ({ mutation: vi.fn(), query: vi.fn(), session: vi.fn() }));
vi.mock("@/lib/convex", () => ({ getConvexClient: () => ({ mutation, query }) }));
vi.mock("@/lib/applicant-session", () => ({ getApplicantSessionHash: session }));
import { GET, POST } from "./route";
function post(body: unknown, origin = "https://test.invalid") { return new NextRequest("https://test.invalid/api/applicant/female-review", { method: "POST", headers: { origin }, body: JSON.stringify(body) }); }
beforeEach(() => { vi.clearAllMocks(); session.mockResolvedValue("cookie-hash"); mutation.mockResolvedValue({}); query.mockResolvedValue([]); });
test("unauthenticated requests fail before backend access", async () => {
  session.mockResolvedValue(null);
  expect((await GET(new NextRequest("https://test.invalid/api/applicant/female-review"))).status).toBe(401);
  expect((await POST(post({ action: "respond", interestId: "id", decision: "accept" }))).status).toBe(401);
  expect(query).not.toHaveBeenCalled(); expect(mutation).not.toHaveBeenCalled();
});
test("GET is read-only and hashes the token", async () => {
  const token = "a".repeat(64);
  expect((await GET(new NextRequest("https://test.invalid/api/applicant/female-review?interestId=id&reviewToken=" + token))).status).toBe(200);
  expect(query.mock.calls[0][1]).toEqual({ sessionHash: "cookie-hash", interestId: "id", reviewTokenHash: createHash("sha256").update(token).digest("hex") });
  expect(mutation).not.toHaveBeenCalled();
});
test("cross-origin mutation is rejected", async () => { expect((await POST(post({ action: "confirm", interestId: "id", confirmed: true }, "https://evil.invalid"))).status).toBe(403); expect(mutation).not.toHaveBeenCalled(); });
for (const body of [null, [], {}, { action: "respond", interestId: "id", decision: "keep_open" }, { action: "confirm", interestId: "id", confirmed: "true" }, { action: "respond", interestId: "id", decision: "accept", sessionHash: "forged" }, { action: "respond", interestId: "id", decision: "accept", reviewToken: "bad" }]) test("reject invalid payload " + JSON.stringify(body), async () => { expect((await POST(post(body))).status).toBe(400); expect(mutation).not.toHaveBeenCalled(); });
test("explicit sister confirmation uses session cookie", async () => { expect((await POST(post({ action: "confirm", interestId: "id", confirmed: true }))).status).toBe(200); expect(mutation.mock.calls[0][1]).toEqual({ sessionHash: "cookie-hash", interestId: "id", confirmed: true }); });
test("backend errors do not leak private data", async () => { mutation.mockRejectedValue(new Error("secret profile data")); const response = await POST(post({ action: "respond", interestId: "id", decision: "decline", decisionNote: "Synthetic reason" })); expect(response.status).toBe(409); expect(JSON.stringify(await response.json())).not.toContain("secret profile"); });

test("dashboard forwards bounded cursor under cookie identity and remains inert", async () => {
  query.mockResolvedValue({ page: [], isDone: false, continueCursor: "next" });
  const response = await GET(new NextRequest("https://test.invalid/api/applicant/female-review?cursor=previous"));
  expect(await response.json()).toEqual({ page: [], isDone: false, continueCursor: "next" });
  expect(query.mock.calls[0][1]).toEqual({ sessionHash: "cookie-hash", paginationOpts: { cursor: "previous", numItems: 50 } });
  expect(mutation).not.toHaveBeenCalled();
});
test("dashboard rejects empty cursor before backend access", async () => {
  expect((await GET(new NextRequest("https://test.invalid/api/applicant/female-review?cursor="))).status).toBe(400);
  expect(query).not.toHaveBeenCalled();
});

test("origin uses incoming host while preserving protocol and host checks", async () => {
 const body = JSON.stringify({ action: "respond", interestId: "id", decision: "accept" });
 const make = (origin: string) => new NextRequest("http://localhost:3491/api/applicant/female-review", { method: "POST", headers: { host: "127.0.0.1:3491", origin }, body });
 expect((await POST(make("http://127.0.0.1:3491"))).status).toBe(200);
 for (const origin of ["https://127.0.0.1:3491", "ftp://127.0.0.1:3491", "http://evil.invalid", "null"]) expect((await POST(make(origin))).status).toBe(403);
 expect(mutation).toHaveBeenCalledOnce();
});

for (const approved of [true, false]) test("brother final explicit boolean " + approved, async () => {
 const reviewToken = "b".repeat(64);
 const note = approved ? {} : {decisionNote:"Synthetic reason"};
 expect((await POST(post({ action: "brother_final", interestId: "id", approved, reviewToken, ...note }))).status).toBe(200);
 expect(mutation.mock.calls[0][1]).toEqual({...note,sessionHash:"cookie-hash",interestId:"id",approved,reviewTokenHash:createHash("sha256").update(reviewToken).digest("hex")});
});
for (const extra of [{}, {approved:"true"}, {approved:1}, {approved:null}, {approved:true,sessionHash:"forged"}, {approved:true,decision:"accept"}, {approved:true,reviewToken:"bad"}, {approved:true,reviewToken:null}]) test("reject malformed brother final " + JSON.stringify(extra), async () => {
 expect((await POST(post({action:"brother_final",interestId:"id",...extra}))).status).toBe(400); expect(mutation).not.toHaveBeenCalled();
});
test("brother final requires cookie and same origin", async () => {
 const body={action:"brother_final",interestId:"id",approved:true};
 expect((await POST(post(body,"https://evil.invalid"))).status).toBe(403);
 session.mockResolvedValue(null); expect((await POST(post(body))).status).toBe(401); expect(mutation).not.toHaveBeenCalled();
});
test("stale final decisions return generic private conflict",async()=>{
 mutation.mockRejectedValue(new Error("counterparty declined secret"));
 const response=await POST(post({action:"brother_final",interestId:"id",approved:false,decisionNote:"Synthetic reason"}));
 expect(response.status).toBe(409); expect(JSON.stringify(await response.json())).not.toContain("counterparty");
 expect(response.headers.get("cache-control")).toContain("no-store");
});

for (const [message, status] of [['Female review unavailable', 409], ['Unauthorized', 401], ['network upstream failed', 409]] as const) test('detail failure remains explicit, not an empty success: ' + message, async () => {
 query.mockRejectedValue(new Error(message));
 const response = await GET(new NextRequest('https://test.invalid/api/applicant/female-review?interestId=stale'));
 expect(response.status).toBe(status);
 expect(await response.json()).toHaveProperty('error');
 expect(response.headers.get('cache-control')).toContain('no-store');
 expect(mutation).not.toHaveBeenCalled();
});

for (const action of ["brother_final", "confirm"] as const) test(action + " returns established private active-match notice, not authentication failure", async () => {
 mutation.mockRejectedValue(new Error("Applicant already has an active match"));
 const response = await POST(post({ action, interestId: "id", ...(action === "confirm" ? { confirmed: true } : { approved: true }) }));
 expect(response.status).toBe(409);
 expect(await response.json()).toEqual({ error: "This connection cannot become a match while either participant has another active match. Please contact the team for help." });
 expect(response.headers.get("cache-control")).toContain("no-store");
 expect(response.headers.get("set-cookie")).toBeNull();
});

for (const [action, field] of [["brother_final", "approved"], ["confirm", "confirmed"]]) test(action + " forwards only explicit true final acknowledgment", async () => {
  expect((await POST(post({action, interestId:"id", [field]:true, confirmationAcknowledged:true}))).status).toBe(200);
  expect(mutation.mock.calls[0][1]).toMatchObject({confirmationAcknowledged:true});
  mutation.mockClear();
  expect((await POST(post({action, interestId:"id", [field]:true, confirmationAcknowledged:"true"}))).status).toBe(200);
  expect(mutation.mock.calls[0][1]).not.toHaveProperty("confirmationAcknowledged");
});
