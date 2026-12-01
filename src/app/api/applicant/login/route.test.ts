// @vitest-environment node
import { getFunctionName } from "convex/server";
import { NextRequest } from "next/server";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
const mocks = vi.hoisted(() => ({ mutation: vi.fn(), email: vi.fn(), order: [] as string[] }));
vi.mock("@/lib/convex", () => ({ getConvexClient: () => mocks }));
vi.mock("@/lib/email", () => ({ sendApplicantMagicLoginEmail: mocks.email }));
import { POST } from "./route";
const request = () => new NextRequest("https://synthetic.invalid/api/applicant/login", { method: "POST", body: JSON.stringify({ email: "synthetic@example.invalid" }) });
beforeEach(() => {
  vi.resetAllMocks(); mocks.order.length = 0;
  vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "synthetic");
  mocks.mutation.mockImplementation(async fn => {
    const name = getFunctionName(fn); mocks.order.push(name);
    if (name === "applicantAuth:createLoginToken") return { registrationId: "synthetic-id", name: "Synthetic", email: "synthetic@example.invalid" };
    if (name === "outboundSendReservations:reserve") return "reservation";
    return null;
  });
  mocks.email.mockImplementation(async () => { mocks.order.push("email"); return { success: true }; });
});
afterEach(() => vi.unstubAllEnvs());
test("login durably reserves before provider call and records acceptance afterward", async () => {
  expect((await POST(request())).status).toBe(200);
  expect(mocks.order).toEqual(["applicantAuth:createLoginToken", "outboundSendReservations:reserve", "email", "outboundSendReservations:recordAccepted"]);
});
test("reservation failure prevents any external mail", async () => {
  mocks.mutation.mockImplementation(async fn => {
    if (getFunctionName(fn) === "applicantAuth:createLoginToken") return { registrationId: "id", name: "Synthetic", email: "synthetic@example.invalid" };
    throw new Error("reservation failed");
  });
  expect((await POST(request())).status).toBe(500);
  expect(mocks.email).not.toHaveBeenCalled();
});
for (const throws of [false, true]) test("ambiguous send remains unresolved: throws=" + throws, async () => {
  if (throws) mocks.email.mockRejectedValue(new Error("timeout"));
  else mocks.email.mockResolvedValue({ success: false, error: "timeout" });
  expect((await POST(request())).status).toBe(500);
  expect(mocks.mutation.mock.calls.map(([fn]) => getFunctionName(fn))).not.toContain("outboundSendReservations:recordAccepted");
});
test("unknown identity remains enumeration-safe without send or reservation", async () => {
  mocks.mutation.mockResolvedValue(null);
  expect(await (await POST(request())).json()).toEqual({ success: true });
  expect(mocks.mutation).toHaveBeenCalledTimes(1);
  expect(mocks.email).not.toHaveBeenCalled();
});
test("failed acceptance bookkeeping never retries the provider", async () => {
  mocks.mutation.mockImplementation(async fn => {
    const name = getFunctionName(fn);
    if (name === "applicantAuth:createLoginToken") return { registrationId: "id", name: "Synthetic", email: "synthetic@example.invalid" };
    if (name === "outboundSendReservations:reserve") return "reservation";
    throw new Error("bookkeeping timeout");
  });
  expect((await POST(request())).status).toBe(500);
  expect(mocks.email).toHaveBeenCalledTimes(1);
});
