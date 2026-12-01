// @vitest-environment node
import crypto from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn() }));
vi.mock("../src/lib/convex", () => ({ getConvexClient: () => mocks }));
import { GET, POST } from "../src/app/api/admin/pending-information/route";
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
function request(method: string, token?: string, body?: unknown, origin?: string) {
  return new NextRequest("https://admin.example/api/admin/pending-information", { method, headers: { ...(token ? { cookie: "admin_token=" + token } : {}), ...(origin ? { origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
test("HTTP endpoints reject unauthenticated and applicant sessions before backend calls", async () => {
  vi.stubEnv("ADMIN_PASSWORD", "synthetic");
  for (const token of [undefined, "applicant-token", "a".repeat(64)]) {
    expect((await GET(request("GET", token))).status).toBe(401);
    expect((await POST(request("POST", token, { id: "x", pendingMoreInformation: true }))).status).toBe(401);
  }
  expect(mocks.query).not.toHaveBeenCalled(); expect(mocks.mutation).not.toHaveBeenCalled();
});
test("admin proxy only forwards label fields, guards origin and disables caching", async () => {
  vi.stubEnv("ADMIN_PASSWORD", "synthetic"); vi.stubEnv("ADMIN_TOKEN_SALT", "salt");
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "synthetic-service");
  const token = crypto.createHash("sha256").update("syntheticsalt").digest("hex");
  mocks.query.mockResolvedValue(["synthetic-id"]); mocks.mutation.mockResolvedValue(null);
  const response = await GET(request("GET", token));
  expect(await response.json()).toEqual({ ids: ["synthetic-id"] });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect((await POST(request("POST", token, { id: "x", pendingMoreInformation: true }, "https://evil.example"))).status).toBe(403);
  expect((await POST(request("POST", token, { id: "x", pendingMoreInformation: "true" }, "https://admin.example"))).status).toBe(400);
  expect((await POST(request("POST", token, { id: "x", pendingMoreInformation: true, status: "approved" }, "https://admin.example"))).status).toBe(200);
  expect(mocks.mutation.mock.calls[0][1]).toEqual({ adminSecret: "synthetic-service", id: "x", pendingMoreInformation: true });
});

test("authenticated POST missing origin and absent service credential fail closed", async () => {
 vi.stubEnv("ADMIN_PASSWORD", "synthetic"); vi.stubEnv("ADMIN_TOKEN_SALT", "salt"); vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "");
 const token = crypto.createHash("sha256").update("syntheticsalt").digest("hex");
 expect((await GET(request("GET",token))).status).toBe(503);
 expect((await POST(request("POST",token,{id:"x",pendingMoreInformation:true}))).status).toBe(403);
 expect((await POST(request("POST",token,{id:"x",pendingMoreInformation:true},"https://admin.example"))).status).toBe(503);
 expect(mocks.mutation).not.toHaveBeenCalled();
});
