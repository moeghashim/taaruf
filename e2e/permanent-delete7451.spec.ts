import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
const origin = "http://127.0.0.1:37451";
// All API responses are synthetic. No Convex request, real credentials, or erasure.
for (const width of [1280, 390, 320]) {
 test("release-stop and minimal register at " + width, async ({ page, context }, info) => {
  await page.setViewportSize({ width, height: 1000 });
  await context.addCookies([{ name: "admin_token", value: crypto.createHash("sha256").update("synthetic-deletionsynthetic-salt").digest("hex"), url: origin }]);
  const calls: { kind: string; name: string; args: unknown }[] = [];
  const escaped: string[] = [];
  await page.routeWebSocket("**/*", socket => socket.close());
  await page.route("**/*", async route => {
   const url = new URL(route.request().url());
   if (url.origin !== origin) { escaped.push(url.origin); return route.abort(); }
   if (!url.pathname.startsWith("/api/")) return route.continue();
   if (["/api/admin/non-responsive", "/api/admin/pending-information"].includes(url.pathname)) return route.fulfill({ json: { ids: [] } });
   if (url.pathname !== "/api/admin/bridge") return route.fulfill({ status: 403, json: { error: "Unmocked API blocked" } });
   const body = route.request().postDataJSON(); calls.push(body);
   if (body.kind !== "query") return route.fulfill({ status: 403, json: { error: "Synthetic writes forbidden" } });
   let result: unknown = [];
   if (body.name === "settings.get") result = "Synthetic admin";
   if (body.name === "registrations.getAll") result = [{ _id: "synthetic-registration", _creationTime: 1, name: "Synthetic Applicant", email: "synthetic@example.invalid", publicApplicantNumber: 7451, age: 30, gender: "male", status: "approved", imageUrls: [], imageStorageIds: [] }];
   if (body.name === "events.profileFilterCatalog") result = { page: [], isDone: true, continueCursor: "" };
   if (body.name === "interests.getByRegistration") result = { inbound: [], outbound: [] };
   if (body.name === "permanentDeletion.preview") result = { blockers: ["permanentDeletionReleaseGate: release is blocked"], photos: 0, fingerprint: "synthetic-not-valid", confirmation: "DELETE 7451" };
   if (body.name === "permanentDeletion.register") result = [{ applicantNumber: 7450, feeStatus: "paid" }, { applicantNumber: 7449, feeStatus: "unpaid" }, { applicantNumber: 7448, feeStatus: "unknown" }];
   return route.fulfill({ json: { result } });
  });
  await page.goto("/admin/profiles?profile=synthetic-registration");
  const button = page.getByRole("button", { name: "Delete profile", exact: true });
  await expect(button).toBeVisible();
  page.once("dialog", dialog => dialog.dismiss());
  await button.click();
  expect(calls.filter(c => c.name === "permanentDeletion.preview")).toHaveLength(0);
  page.once("dialog", dialog => dialog.accept());
  await button.click();
  await expect(page.getByText(/Deletion blocked:.*permanentDeletionReleaseGate/)).toBeVisible();
  expect(calls.filter(c => c.name === "permanentDeletion.preview")).toHaveLength(1);
  expect(calls.filter(c => c.kind === "mutation")).toEqual([]);
  await page.screenshot({ path: info.outputPath("release-stop.png"), fullPage: true });
  await page.goto("/admin/deleted");
  await expect(page.getByRole("heading", { name: "Deleted applicants", exact: true })).toBeVisible();
  for (const [number, status] of [[7450, "paid"], [7449, "unpaid"], [7448, "unknown"]]) await expect(page.getByText("Applicant #" + number + " — $10 fee: " + status, { exact: true })).toBeVisible();
  await expect(page.getByText(/Unknown does not mean unpaid/)).toBeVisible();
  await expect(page.getByText("synthetic@example.invalid", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(escaped).toEqual([]);
  expect(calls.filter(c => c.kind === "mutation")).toEqual([]);
  await page.screenshot({ path: info.outputPath("minimal-register.png"), fullPage: true });
  await info.attach("synthetic-api-calls", { body: JSON.stringify(calls, null, 2), contentType: "application/json" });
 });
}

test("local HTTP admin shell denies unauthenticated access", async ({ request }) => {
 const response = await request.get(origin + "/admin/deleted");
 expect(response.status()).toBe(200);
 expect(await response.text()).not.toContain("Applicant #7450");
 const bridge = await request.post(origin + "/api/admin/bridge", { data: { kind: "query", name: "permanentDeletion.register", args: {} } });
 expect(bridge.status()).toBe(401);
});
