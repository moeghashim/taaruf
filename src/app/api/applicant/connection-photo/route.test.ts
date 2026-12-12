import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(()=>({session:vi.fn(),query:vi.fn(),fetch:vi.fn()}));
vi.mock("@/lib/applicant-session",()=>({getApplicantSessionHash:mocks.session}));
vi.mock("@/lib/convex",()=>({getConvexClient:()=>({query:mocks.query})}));
vi.mock("@/lib/admin-server",()=>({getAdminSecret:()=>"server-secret"}));
import { GET } from "./route";
import { connectionPhotoUrl } from "@/lib/connection-photo";
const photo = "a".repeat(64);
const request = (query="interestId=interest&photo="+photo)=>new NextRequest("https://portal.test/api/applicant/connection-photo?"+query);
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("CONVEX_URL","https://test.convex.cloud");vi.stubGlobal("fetch",mocks.fetch);mocks.session.mockResolvedValue("session-hash");mocks.query.mockResolvedValue("https://test.convex.cloud/api/storage/blob");mocks.fetch.mockImplementation(async()=>new Response(new Uint8Array([137,80,78,71]),{headers:{"content-type":"image/png","etag":"secret"}}));});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
test("streams bytes, not capability/redirect; no-store, no upstream etag, authenticated every fetch",async()=>{
 const response=await GET(request());expect(response.status).toBe(200);expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([137,80,78,71]);
 expect(response.headers.get("cache-control")).toContain("no-store");expect(response.headers.get("location")).toBeNull();expect(response.headers.get("etag")).toBeNull();
 expect(mocks.query).toHaveBeenCalledTimes(2);expect(mocks.query.mock.calls[0][1]).toEqual({adminSecret:"server-secret",sessionHash:"session-hash",interestId:"interest",photo});
 expect(mocks.fetch.mock.calls[0][1]).toMatchObject({cache:"no-store",redirect:"error",credentials:"omit"});
 mocks.query.mockRejectedValue(new Error("held"));expect((await GET(request())).status).toBe(404);expect(mocks.fetch).toHaveBeenCalledTimes(1);
});
test("missing sessions, ambiguous scopes, unknown user URLs and duplicate params never fetch",async()=>{
 mocks.session.mockResolvedValueOnce(null);expect((await GET(request())).status).toBe(401);
 for(const query of ["storageId=blob","interestId=i&matchId=m&storageId=b","interestId=i&storageId=b&url=https://evil.test","interestId=i&interestId=j&storageId=b"]){expect((await GET(request(query))).status).toBe(400);}
 expect(mocks.fetch).not.toHaveBeenCalled();
});
test("SSRF targets, credentials, non-storage paths and protocols fail closed",async()=>{
 for(const url of ["https://evil.test/api/storage/blob","http://test.convex.cloud/api/storage/blob","https://user:pass@test.convex.cloud/api/storage/blob","https://test.convex.cloud/api/query","https://test.convex.cloud.evil.test/api/storage/blob","http://127.0.0.1/api/storage/blob"]){mocks.query.mockResolvedValue(url);expect((await GET(request())).status).toBe(404);}
 expect(mocks.fetch).not.toHaveBeenCalled();
});
test("redirects, active content, and revocation during storage fetch never reach browser",async()=>{
 mocks.fetch.mockRejectedValueOnce(new Error("redirect forbidden"));expect((await GET(request())).status).toBe(404);
 mocks.fetch.mockResolvedValueOnce(new Response("<svg/>",{headers:{"content-type":"image/svg+xml"}}));expect((await GET(request())).status).toBe(404);
 mocks.query.mockResolvedValueOnce("https://test.convex.cloud/api/storage/blob").mockRejectedValueOnce(new Error("revoked"));expect((await GET(request())).status).toBe(404);
});
test("relative helper supports interest/match and optional session-bound review issue",()=>{
 const url=new URL(connectionPhotoUrl({interestId:"i"},"b"),"https://portal.test");
 expect(url.searchParams.get("photo")).toMatch(/^[a-f0-9]{64}$/);
 expect(url.searchParams.has("storageId")).toBe(false);
 expect(url.searchParams.get("photo")).not.toBe("b");
 expect(new URL(connectionPhotoUrl({interestId:"other"},"b"),url).searchParams.get("photo")).not.toBe(url.searchParams.get("photo"));
 expect(connectionPhotoUrl({matchId:"m"},"b")).toContain("matchId=m");
 expect(connectionPhotoUrl({interestId:"i"},"b","a".repeat(64))).toContain("reviewTokenHash="+"a".repeat(64));
});

test("bearer shares stream no-store bytes without a session and recheck the exact capability", async () => {
 mocks.session.mockResolvedValue(null);
 const response = await GET(request("shareToken=share-token&photo="+photo));
 expect(response.status).toBe(200);
 expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([137,80,78,71]);
 expect(response.headers.get("cache-control")).toContain("no-store");
 expect(mocks.query).toHaveBeenCalledTimes(2);
 expect(mocks.query.mock.calls[0][1]).toEqual({adminSecret:"server-secret", shareToken:"share-token", photo});
 mocks.query.mockResolvedValue(null);
 expect((await GET(request("shareToken=share-token&photo="+photo))).status).toBe(404);
 expect(mocks.fetch).toHaveBeenCalledTimes(1);
 for (const query of ["shareToken=share-token&interestId=i&photo="+photo, "shareToken=&photo="+photo, "shareToken=share-token&reviewTokenHash="+"a".repeat(64)+"&photo="+photo]) expect((await GET(request(query))).status).toBe(400);
});

test("raw storage identifiers and unsupported selectors never reach the backend",async()=>{
 for(const q of ["interestId=i&storageId=blob", "interestId=i&photo=blob", "interestId=i&photo="+photo+"&storageId=blob"]){expect((await GET(request(q))).status).toBe(400);}
 expect(mocks.query).not.toHaveBeenCalled();expect(mocks.fetch).not.toHaveBeenCalled();
});
