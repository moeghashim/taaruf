// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { getFunctionName } from "convex/server";
import { NextRequest } from "next/server";
import { POST } from "./route";
const { mutation, send } = vi.hoisted(() => ({ mutation: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/convex", () => ({ getConvexClient: () => ({ mutation }) }));
vi.mock("@/lib/admin-server", () => ({ adminRequestError: () => null, getAdminSecret: () => "test" }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));
const claim = { claimed: true, emailId: "email-id", attemptToken: "v2-attempt", name: "Old name", email: "test@example.invalid", eventTitle: "STALE TITLE", eventStartsAt: 1000, eventLocation: "STALE LOCATION", kind: "approved" };
const fresh = { name: "Fresh name", email: claim.email, eventTitle: "Fresh title", eventStartsAt: 2000, eventLocation: "Fresh location", kind: "approved" };
afterEach(() => vi.unstubAllEnvs());
function request(kind = "approved") {
  const token = createHash("sha256").update("password" + "salt").digest("hex");
  return new NextRequest("https://example.invalid/api/admin/event-registration-email", { method: "POST", headers: { "content-type": "application/json", cookie: "admin_token=" + token }, body: JSON.stringify({ eventRegistrationId: "event-row", kind }) });
}
beforeEach(() => {
  vi.stubEnv("ADMIN_PASSWORD", "password"); vi.stubEnv("ADMIN_TOKEN_SALT", "salt");
  mutation.mockReset(); send.mockReset().mockResolvedValue({ data: { id: "mock" } });
});
it("admin send renders fresh validated fields, not claim snapshots", async () => {
  mutation.mockResolvedValueOnce(claim).mockResolvedValueOnce(fresh).mockResolvedValueOnce(null);
  expect((await POST(request())).status).toBe(200);
  expect(mutation.mock.calls[1][1].token).toBe("v2-attempt");
  expect(mutation.mock.calls[2][1].token).toBe("v2-attempt");
  const serialized = JSON.stringify(send.mock.calls[0][0]);
  expect(serialized).toContain("Fresh title"); expect(serialized).toContain("Fresh location");
  expect(serialized).not.toMatch(/STALE|Old name/);
});
it("removal between claim and validation never reaches the provider", async () => {
  mutation.mockResolvedValueOnce(claim).mockRejectedValueOnce(new Error("Event unavailable")).mockResolvedValueOnce(null);
  expect((await POST(request())).status).toBe(409);
  expect(send).not.toHaveBeenCalled();
});
it.each([null, { ...fresh, email: "other@example.invalid" }, { ...fresh, kind: "reminder" }])("missing or changed validated recipient/kind fails closed", async payload => {
  mutation.mockResolvedValueOnce(claim).mockResolvedValueOnce(payload).mockResolvedValueOnce(null);
  expect((await POST(request())).status).toBe(409);
  expect(send).not.toHaveBeenCalled();
});

it("revalidates after token issuance and records archive suppression without sending", async () => {
  mutation.mockResolvedValueOnce({ ...claim, kind: "reminder" }).mockResolvedValueOnce("registration").mockRejectedValueOnce(new Error("Participant is archived")).mockResolvedValueOnce(null);
  const response = await POST(request("reminder"));
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ success: false, error: "Participant is archived" });
  expect(mutation.mock.calls.map(c => getFunctionName(c[0]))).toEqual(["events:claimEventRegistrationEmailV2", "applicantAuth:createLoginToken", "events:validateEventRegistrationEmailV2", "events:recordEventRegistrationEmailFailureV2"]);
  expect(send).not.toHaveBeenCalled();
});
it("records token issuance failure rather than leaving a stale claim", async () => {
  mutation.mockResolvedValueOnce({ ...claim, kind: "reminder" }).mockRejectedValueOnce(new Error("Participant is archived")).mockResolvedValueOnce(null);
  expect((await POST(request("reminder"))).status).toBe(409);
  expect(getFunctionName(mutation.mock.calls[2][0])).toBe("events:recordEventRegistrationEmailFailureV2");
  expect(send).not.toHaveBeenCalled();
});
it("still sends active reminders after fresh validation", async () => {
  mutation.mockResolvedValueOnce({ ...claim, kind: "reminder" }).mockResolvedValueOnce("registration").mockResolvedValueOnce({ ...fresh, kind: "reminder" }).mockResolvedValueOnce(null);
  expect((await POST(request("reminder"))).status).toBe(200);
  expect(send).toHaveBeenCalledOnce();
  expect(getFunctionName(mutation.mock.calls[3][0])).toBe("events:recordEventRegistrationEmailSuccessV2");
});
