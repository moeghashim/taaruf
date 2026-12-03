// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
const query = vi.fn();
vi.mock("convex/browser", () => ({ ConvexHttpClient: class { query = query; } }));
import { GET } from "./route";
afterEach(()=>{vi.unstubAllEnvs();query.mockReset();});
test("HTML response forbids indexing, caching, framing, referrers and active content", async()=>{
 vi.stubEnv("ATTENDANCE_ADMIN_SECRET","synthetic"); vi.stubEnv("VERCEL_ENV","development");
 query.mockResolvedValue({expiresAt:1800604800000,profile:{age:30,gender:"male",prayerCommitment:null}});
 const r=await GET(new Request("https://example.invalid"),{params:Promise.resolve({token:"b".repeat(64)})});
 expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toContain("no-store");
 expect(r.headers.get("x-robots-tag")).toContain("noindex");expect(r.headers.get("referrer-policy")).toBe("no-referrer");
 expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
 const html=await r.text();expect(html).toContain("Shared profile");expect(html).not.toMatch(/<script|<img|<form|href=|private@example/);
 expect(query.mock.calls[0][1].tokenHash).not.toBe("b".repeat(64));
});
test("invalid tokens and unisolated preview never reach backend",async()=>{
 vi.stubEnv("VERCEL_ENV","preview");vi.stubEnv("PREVIEW_BACKEND_ISOLATED","false");
 for(const token of ["invalid","a".repeat(64)]){const r=await GET(new Request("https://example.invalid"),{params:Promise.resolve({token})});expect(r.status).toBe(404);expect(r.headers.get("cache-control")).toContain("no-store");}
 expect(query).not.toHaveBeenCalled();
});
