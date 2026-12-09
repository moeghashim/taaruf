// @vitest-environment node
import { convexTest } from "convex-test";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "../../../../../convex/_generated/api";
import schema from "../../../../../convex/schema";
import { modules } from "../../../../../convex/test.setup";
import type { Doc } from "../../../../../convex/_generated/dataModel";
const mocks = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn(), session: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/convex", () => ({ getConvexClient: () => mocks }));
vi.mock("@/lib/applicant-session", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/applicant-session")>(), getApplicantSessionHash: mocks.session }));
vi.mock("resend", () => ({ Resend: class { emails = { send: mocks.send }; } }));
import { POST as loginPOST } from "../login/route";
import { GET as verifyGET } from "../login/verify/route";
import { applicantSessionCookie, hashToken } from "@/lib/applicant-session";
import { POST as interestPOST } from "../interests/route";
import { GET } from "./route";
import { GET as reviewGET, POST as reviewPOST } from "../female-review/route";
const secret = "synthetic-connection-admin";
beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("ATTENDANCE_ADMIN_SECRET", secret); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://synthetic.invalid"); mocks.send.mockResolvedValue({ data: { id: "synthetic-only" }, error: null }); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

async function fixture(source: Doc<"interests">["source"], female: boolean, olderHistory = true, complete = true) {
  const t = convexTest(schema, modules);
  const { maleId, femaleId, eventId } = await t.run(async ctx => {
    const now = Date.now();
    const base = { age: 30, maritalStatus: "single", education: "College", job: "Engineer", phone: "5550100", status: "approved" as const, profileCompletionStatus: "completed" as const, createdAt: now };
    const maleId = await ctx.db.insert("registrations", { ...base, name: "Synthetic Brother", gender: "male", email: "brother@example.invalid", publicApplicantNumber: 1 });
    const femaleId = await ctx.db.insert("registrations", { ...base, name: "Synthetic Sister", gender: "female", email: "sister@example.invalid", publicApplicantNumber: 73 });
    const outsider = await ctx.db.insert("registrations", { ...base, name: "Other", gender: "male", email: "other@example.invalid", publicApplicantNumber: 3 });
    for (const [registrationId, sessionHash] of [[maleId, "brother"], [femaleId, "sister"], [outsider, "other"]] as const) await ctx.db.insert("applicantSessions", { registrationId, sessionHash, createdAt: now, expiresAt: now + 86400000 });
    const eventId = await ctx.db.insert("events", { title: "Synthetic", eventCode: "synthetic", series: "1plus1_match", eventMonth: "2026-11", location: "Test", startsAt: now - 3600000, endsAt: now - 1800000, status: "completed", maleCapacity: 10, femaleCapacity: 10, interestSubmissionsEnabled: true, interestSubmissionClosesAt: now + 3600000, createdAt: now, updatedAt: now });
    for (const [registrationId, gender] of [[maleId, "male"], [femaleId, "female"]] as const) {
      await ctx.db.insert("eventRegistrations", { eventId, registrationId, gender, registrationStatus: "approved", confirmationStatus: "confirmed", attendanceStatus: "attended", eligibilityStatus: "approved_member", createdAt: now, updatedAt: now });
      await ctx.db.insert("eventAttendees", { eventId, registrationId, addedAt: now });
    }
    if (olderHistory) for (let n = 0; n < 110; n++) await ctx.db.insert("interests", { eventId, fromRegistrationId: female ? femaleId : maleId, toRegistrationId: female ? maleId : femaleId, source: "admin_entered", status: "closed", visibility: female ? "internal_only" : "admin_actionable", createdAt: now, updatedAt: now });
    return { maleId, femaleId, eventId };
  });
  const id = source === "platform_submission"
    ? (await t.mutation(api.applicantInterests.submitInterestNumber, { sessionHash: female ? "sister" : "brother", expectedEventId: eventId, applicantNumber: female ? 1 : 73, applicantName: "Synthetic", photoConsent: "no" })).interestId
    : await t.mutation(api.interests.create, { adminSecret: secret, eventId, fromRegistrationId: female ? femaleId : maleId, toRegistrationId: female ? maleId : femaleId, source });
  if (complete && female) {
    await t.mutation(api.femaleInterestWorkflow.createReview, { adminSecret: secret, interestId: id, reviewTokenHash: "a".repeat(64) });
    await t.query(api.femaleInterestWorkflow.getReviewAccess, { sessionHash: "brother", interestId: id });
    await t.mutation(api.femaleInterestWorkflow.respond, { sessionHash: "brother", interestId: id, decision: "accept" });
    await t.mutation(api.femaleInterestWorkflow.brotherFinal, { sessionHash: "brother", interestId: id, approved: true, confirmationAcknowledged: true });
    await t.mutation(api.femaleInterestWorkflow.confirm, { sessionHash: "sister", interestId: id, confirmed: true, confirmationAcknowledged: true });
  } else if (complete) {
    const discovered = await t.query(api.applicantInterests.getDashboard, { sessionHash: "sister", connectionId: id });
    expect(discovered.inbound.some(row => row.interestId === id)).toBe(true);
    await t.mutation(api.applicantInterests.respondToInbound, { sessionHash: "sister", interestId: id, decision: "accept" });
    for (const sessionHash of ["brother", "sister"]) await t.mutation(api.applicantInterests.giveFinalApproval, { sessionHash, interestId: id, approved: true, confirmationAcknowledged: true });
  }
  mocks.query.mockImplementation((fn, args) => t.query(fn, args));
  mocks.mutation.mockResolvedValue(true);
  mocks.session.mockResolvedValue("brother");
  const matchId = (await t.run(ctx => ctx.db.get(id)))!.matchId!;
  return { t, id, matchId, maleId, femaleId, eventId };
}

for (const source of ["platform_submission", "admin_entered", "email", "whatsapp"] as const) for (const female of [false, true]) test(`${source} requested ${female ? "female" : "general"} pending/released connection survives 110 older closed rows`, async () => {
  const { t, id, matchId } = await fixture(source, female);
  for (const released of [false, true]) {
    if (released) await t.mutation(api.matches.updateStatus, { adminSecret: secret, id: matchId, status: "contact_shared" });
    for (const sessionHash of ["brother", "sister"]) {
      mocks.session.mockResolvedValue(sessionHash);
      const response = female && sessionHash === "brother"
        ? await reviewGET(new NextRequest(`https://synthetic.invalid/api/applicant/female-review?interestId=${id}`))
        : await GET(new NextRequest(`https://synthetic.invalid/api/applicant/me?connection=${id}`));
      expect(response.status).toBe(200);
      const payload = await response.json();
      const row = female && sessionHash === "brother" ? payload : [...payload.inbound, ...payload.outbound, ...payload.privateDocumented].find((row: { interestId: string }) => row.interestId === id);
      expect(row.interestId).toBe(id);
      const profile = row.profile ?? row.counterparty;
      expect(profile.email).toBe(released ? `${sessionHash === "brother" ? "sister" : "brother"}@example.invalid` : null);
      if (female && sessionHash === "sister") expect(row.femaleWorkflow).toBe(true);
      if (sessionHash === "brother" && female) expect(JSON.stringify(row)).not.toContain("Synthetic Sister");
      if (sessionHash === "brother" && !female) expect(profile.label).toBe(source === "platform_submission" ? "Synthetic Sister" : "Applicant #73");
      expect(JSON.stringify(row)).not.toContain("reviewTokenHash");
    }
  }
  await t.mutation(api.matches.setPausedForApplicant, { decisionNote: "Synthetic decision reason", sessionHash: "brother", interestId: id, paused: true });
  const paused = await t.query(api.applicantInterests.getDashboard, { sessionHash: female ? "sister" : "brother", connectionId: id });
  expect([...paused.inbound, ...paused.outbound, ...paused.privateDocumented].find(row => row.interestId === id)?.paused).toBe(true);
});

test("old female rows serialize their discriminator independently of newer review pages", async () => {
  const { t, id } = await fixture("email", true, false);
  await t.run(async ctx => {
    const { _id, _creationTime, ...copy } = (await ctx.db.get(id))!;
    void _id; void _creationTime;
    for (let n = 0; n < 110; n++) await ctx.db.insert("interests", { ...copy, matchId: undefined, status: "closed", femaleWorkflow: { state: "declined" } });
  });
  mocks.session.mockResolvedValue("sister");
  const response = await GET(new NextRequest("https://synthetic.invalid/api/applicant/me"));
  const payload = await response.json();
  expect(payload.privateDocumented.find((row: { interestId: string }) => row.interestId === id)?.femaleWorkflow).toBe(true);
  expect(mocks.query).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(payload)).not.toContain("reviewTokenHash");
});

test("requested lookup denies unrelated, anonymous and stale records", async () => {
  const { t, id, matchId } = await fixture("email", false);
  const request = () => new NextRequest(`https://synthetic.invalid/api/applicant/me?connection=${id}`);
  mocks.session.mockResolvedValue("other");
  expect((await GET(request())).status).toBe(404);
  await expect(t.query(api.applicantInterests.getDashboard, { sessionHash: "other", connectionId: id })).rejects.toThrow("Connection unavailable");
  mocks.session.mockResolvedValue(null);
  expect((await GET(request())).status).toBe(401);
  await expect(t.query(api.applicantInterests.getDashboard, { sessionHash: "missing", connectionId: id })).rejects.toThrow("Unauthorized");
  mocks.session.mockResolvedValue("brother");
  await t.mutation(api.matches.updateStatus, { adminSecret: secret, id: matchId, status: "closed" });
  expect((await GET(request())).status).toBe(404);
});

test("requested reset and privately unshared female reviews are unavailable", async () => {
  const { t, id, matchId, femaleId } = await fixture("email", false);
  await t.mutation(api.matches.updateStatus, { adminSecret: secret, id: matchId, status: "closed" });
  const privateId = await t.mutation(api.applicantInterests.submitInterestNumber, { sessionHash: "sister", expectedEventId: (await t.run(ctx => ctx.db.get(id)))!.eventId, applicantNumber: 1, applicantName: "Synthetic", photoConsent: "no" });
  await expect(t.query(api.applicantInterests.getDashboard, { sessionHash: "brother", connectionId: privateId.interestId })).rejects.toThrow("Connection unavailable");
  await t.mutation(api.interests.updateStatus, { adminSecret: secret, id: privateId.interestId, status: "closed" });
  const next = await t.mutation(api.interests.create, { adminSecret: secret, fromRegistrationId: (await t.run(ctx => ctx.db.get(id)))!.fromRegistrationId, toRegistrationId: femaleId, eventId: (await t.run(ctx => ctx.db.get(id)))!.eventId, source: "email" });
  await t.run(ctx => ctx.db.patch(next, { testReset: { at: Date.now(), reason: "Historical reset fixture", actor: "admin" } }));
  await expect(t.query(api.applicantInterests.getDashboard, { sessionHash: "brother", connectionId: next })).rejects.toThrow("Connection unavailable");
});

test("female requested reviews deny unrelated and anonymous sessions beyond history limits", async () => {
  const { t, id } = await fixture("email", true);
  const request = () => new NextRequest(`https://synthetic.invalid/api/applicant/female-review?interestId=${id}`);
  mocks.session.mockResolvedValue("other");
  expect((await reviewGET(request())).status).toBe(401);
  await expect(t.query(api.femaleInterestWorkflow.getReviewAccess, { sessionHash: "other", interestId: id })).rejects.toThrow("Unauthorized");
  mocks.session.mockResolvedValue(null);
  expect((await reviewGET(request())).status).toBe(401);
});

test("pending general access and malformed requested identifiers retain their boundaries", async () => {
  const { t, maleId } = await fixture("email", false);
  await t.run(ctx => ctx.db.patch(maleId, { status: "pending" }));
  const response = await GET(new NextRequest("https://synthetic.invalid/api/applicant/me"));
  expect(response.status).toBe(200);
  expect((await response.json()).applicant.status).toBe("pending");
  mocks.query.mockClear();
  expect((await GET(new NextRequest("https://synthetic.invalid/api/applicant/me?connection="))).status).toBe(400);
  expect(mocks.query).not.toHaveBeenCalled();
});

test("both ordinary emitted notification URLs resolve their connection beyond 110 closed rows", async () => {
  const { t, id: original, eventId } = await fixture("email", false, true, false);
  await t.mutation(api.interests.updateStatus, { adminSecret: secret, id: original, status: "closed" });
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const post = (body: object) => interestPOST(new NextRequest("https://synthetic.invalid/api/applicant/interests", { method: "POST", body: JSON.stringify(body) }));
  const submission = await post({ action: "submit_number", expectedEventId: eventId, applicantNumber: 73, applicantName: "Synthetic", photoConsent: "no" });
  expect(submission.status).toBe(200);
  const id = (await submission.json()).result.interestId;
  expect(mocks.send).toHaveBeenCalledTimes(1);
  async function land(index: number, sessionHash: string, expectedStatus: string) {
    const message = mocks.send.mock.calls[index][0];
    const url = new URL(/href="([^"]+)"/.exec(message.html)![1]);
    expect(url.pathname).toBe("/me"); expect(url.searchParams.get("connection")).toBe(id);
    expect(message.text).toContain(url.toString());
    mocks.session.mockResolvedValue(sessionHash);
    const response = await GET(new NextRequest(`https://synthetic.invalid/api/applicant/me${url.search}`));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect([...payload.inbound, ...payload.outbound].find((row: { interestId: string }) => row.interestId === id)?.flowStatus).toBe(expectedStatus === "contact_shared" ? "contact_shared" : "in_progress");
    if (sessionHash === "brother") expect(JSON.stringify(message)).not.toContain("Synthetic Sister");
  }
  await land(0, "sister", "awaiting_inbound_response");
  expect((await post({ action: "respond", interestId: id, decision: "accept" })).status).toBe(200);
  expect((await post({ action: "final_approval", interestId: id, approved: true, confirmationAcknowledged: true })).status).toBe(200);
  expect(mocks.send).toHaveBeenCalledTimes(2);
  await land(1, "brother", "awaiting_final_approvals");
});

for (const confirmed of [false, true]) test(`selected older female review supports decision=${confirmed} and pause/resume outside its first history page`, async () => {
  const { t, id } = await fixture("email", true, false, false);
  await t.mutation(api.femaleInterestWorkflow.createReview, { adminSecret: secret, interestId: id, reviewTokenHash: "a".repeat(64) });
  await t.mutation(api.femaleInterestWorkflow.respond, { sessionHash: "brother", interestId: id, decision: "accept" });
  await t.run(async ctx => {
    const { _id, _creationTime, ...history } = (await ctx.db.get(id))!;
    void _id; void _creationTime;
    for (let n = 0; n < 60; n++) await ctx.db.insert("interests", { ...history, status: "closed", femaleWorkflow: { state: "declined" } });
  });
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  mocks.session.mockResolvedValue("sister");
  const firstPage = await t.query(api.femaleInterestWorkflow.getDashboardPage, { sessionHash: "sister", paginationOpts: { cursor: null, numItems: 50 } });
  expect(firstPage.page).toHaveLength(0); expect(firstPage.isDone).toBe(false);
  for (const row of firstPage.page) expect(row).toEqual({ interestId: expect.any(String), role: "sister", state: "closed", ownDecision: "pending", ownAction: null, ownActionStage: null, paused: false, reviewExpired: false, canPause: false, canView: false });
  expect(firstPage.page.some(row => row.interestId === id)).toBe(false);
  const get = () => reviewGET(new NextRequest(`https://synthetic.invalid/api/applicant/female-review?interestId=${id}`));
  expect((await (await get()).json()).state).toBe("in_review");
  const decide = () => reviewPOST(new NextRequest("https://synthetic.invalid/api/applicant/female-review", { method: "POST", headers: { origin: "https://synthetic.invalid", host: "synthetic.invalid" }, body: JSON.stringify({ action: "confirm", interestId: id, confirmed, confirmationAcknowledged: confirmed, decisionNote: "Synthetic decision reason" }) }));
  mocks.session.mockResolvedValue("other"); expect((await decide()).status).toBe(401);
  mocks.session.mockResolvedValue(null); expect((await decide()).status).toBe(401);
  mocks.session.mockResolvedValue("sister"); expect((await decide()).status).toBe(200);
  if (!confirmed) { expect((await get()).status).toBe(409); return; }
  expect((await (await get()).json()).state).toBe("in_review");
  for (const paused of [true, false]) {
    const response = await interestPOST(new NextRequest("https://synthetic.invalid/api/applicant/interests", { method: "POST", body: JSON.stringify({ action: paused ? "pause_connection" : "resume_connection", interestId: id, decisionNote: "Synthetic decision reason" }) }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({error: "Pause unavailable until contact release"});
  }
  expect((await t.run(ctx => ctx.db.get(id)))?.matchId).toBeUndefined();
  await t.mutation(api.femaleInterestWorkflow.brotherFinal, {sessionHash: "brother", interestId: id, approved: true, confirmationAcknowledged: true});
  await t.mutation(api.femaleInterestWorkflow.releaseContacts, {adminSecret: secret, interestId: id});
  for (const paused of [true, false]) {
    const action = paused ? "pause_connection" : "resume_connection";
    expect((await interestPOST(new NextRequest("https://synthetic.invalid/api/applicant/interests", { method: "POST", body: JSON.stringify({ action, interestId: id, decisionNote: "Synthetic decision reason" }) }))).status).toBe(200);
    const response = await get(); expect(response.status).toBe(200);
    expect((await response.json()).paused).toBe(paused);
  }
});

async function requestMagicLink(email: string, next: string) {
  const response = await loginPOST(new NextRequest("https://synthetic.invalid/api/applicant/login", { method: "POST", body: JSON.stringify({ email, next }) }));
  expect(response.status).toBe(200);
  const message = mocks.send.mock.calls.at(-1)![0];
  return new URL(/href="([^"]+)"/.exec(message.html)![1]);
}

for (const source of ["platform_submission", "admin_entered", "email", "whatsapp"] as const) for (const female of [false, true]) for (const released of [false, true]) test(`expired-session ${source} ${female ? "female" : "general"} magic login returns to ${released ? "released" : "pending"} target`, async () => {
  const { t, id, matchId } = await fixture(source, female);
  if (released) await t.mutation(api.matches.updateStatus, { adminSecret: secret, id: matchId, status: "contact_shared" });
  if (female) await t.run(async ctx => {
    const { _id, _creationTime, ...history } = (await ctx.db.get(id))!;
    void _id; void _creationTime;
    for (let n = 0; n < 60; n++) await ctx.db.insert("interests", { ...history, matchId: undefined, status: "closed", femaleWorkflow: { state: "declined" } });
  });
  await t.run(async ctx => {
    const session = await ctx.db.query("applicantSessions").withIndex("by_sessionHash", q => q.eq("sessionHash", "brother")).unique();
    await ctx.db.patch(session!._id, { expiresAt: Date.now() - 1 });
  });
  const destination = female ? `/dashboard?femaleReview=${id}` : `/me?connection=${id}`;
  const targetRequest = () => new NextRequest(female ? `https://synthetic.invalid/api/applicant/female-review?interestId=${id}` : `https://synthetic.invalid/api/applicant/me?connection=${id}`);
  expect((await (female ? reviewGET(targetRequest()) : GET(targetRequest()))).status).toBe(401);
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const link = await requestMagicLink("brother@example.invalid", destination + "&reviewToken=never-forward-this-secret");
  expect(link.searchParams.get("next")).toBe(destination);
  expect(link.toString()).not.toContain("never-forward-this-secret");
  const verified = await verifyGET(new NextRequest(link));
  expect(verified.status).toBe(307);
  expect(verified.headers.get("location")).toBe("https://synthetic.invalid" + destination);
  expect(verified.headers.get("referrer-policy")).toBe("no-referrer");
  const cookie = verified.cookies.get(applicantSessionCookie)!;
  expect(cookie.httpOnly).toBe(true); expect(cookie.sameSite).toBe("lax");
  mocks.session.mockResolvedValue(hashToken(cookie.value));
  const landed = await (female ? reviewGET(targetRequest()) : GET(targetRequest()));
  expect(landed.status).toBe(200);
  const payload = await landed.json();
  const profile = female ? payload.profile : payload.outbound.find((row: { interestId: string }) => row.interestId === id)?.counterparty;
  expect(profile.email).toBe(released ? "sister@example.invalid" : null);
  if (female) expect(JSON.stringify(payload)).not.toContain("Synthetic Sister");
  else expect(profile.label).toBe(source === "platform_submission" ? "Synthetic Sister" : "Applicant #73");
  const replay = await verifyGET(new NextRequest(link));
  const retry = new URL(replay.headers.get("location")!);
  expect(retry.pathname).toBe("/login"); expect(retry.searchParams.get("next")).toBe(destination);
  expect(retry.searchParams.get("error")).toBe("invalid"); expect(retry.searchParams.has("token")).toBe(false);
});

for (const destination of ["https://evil.invalid", "//evil.invalid", "/\\evil.invalid", "%2f%2fevil.invalid", "/me%3fconnection=target", "/me?connection=%2f%2fevil.invalid", "/me?connection=a&connection=b"]) test(`login and verify independently reject ${destination}`, async () => {
  const { t } = await fixture("email", false, false, false);
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const link = await requestMagicLink("brother@example.invalid", destination);
  expect(link.searchParams.has("next")).toBe(false);
  link.searchParams.set("next", destination);
  const verified = await verifyGET(new NextRequest(link));
  expect(verified.headers.get("location")).toBe("https://synthetic.invalid/me");
});

test("capability cutoff denies the magic link while retaining only a safe retry destination", async () => {
  const { t, id } = await fixture("email", false);
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const destination = `/me?connection=${id}`;
  const link = await requestMagicLink("brother@example.invalid", destination);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
  await t.mutation(api.settings.set, { adminSecret: secret, key: "capabilitySecurityCutoffMs", value: String(Date.now()) });
  const response = await verifyGET(new NextRequest(link));
  const retry = new URL(response.headers.get("location")!);
  expect(retry.searchParams.get("next")).toBe(destination); expect(retry.searchParams.get("error")).toBe("invalid");
  expect(response.cookies.get(applicantSessionCookie)).toBeUndefined();
});

for (const female of [false, true]) test(`reauthentication grants no access to unrelated or closed ${female ? "review" : "general"} connections`, async () => {
  const { t, id, matchId } = await fixture("email", female);
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const destination = female ? `/dashboard?femaleReview=${id}` : `/me?connection=${id}`;
  const land = () => female ? reviewGET(new NextRequest(`https://synthetic.invalid/api/applicant/female-review?interestId=${id}`)) : GET(new NextRequest(`https://synthetic.invalid/api/applicant/me?connection=${id}`));
  const other = await verifyGET(new NextRequest(await requestMagicLink("other@example.invalid", destination)));
  mocks.session.mockResolvedValue(hashToken(other.cookies.get(applicantSessionCookie)!.value));
  expect((await land()).status).toBe(female ? 401 : 404);
  await t.mutation(api.matches.updateStatus, { adminSecret: secret, id: matchId, status: "closed" });
  const own = await verifyGET(new NextRequest(await requestMagicLink("brother@example.invalid", destination)));
  mocks.session.mockResolvedValue(hashToken(own.cookies.get(applicantSessionCookie)!.value));
  expect((await land()).status).toBe(female ? 409 : 404);
});

test("missing login tokens preserve a safe destination without disclosing incoming secrets", async () => {
  const next = "/dashboard?femaleReview=older&reviewToken=private-secret";
  const url = new URL("https://synthetic.invalid/api/applicant/login/verify"); url.searchParams.set("next", next);
  const response = await verifyGET(new NextRequest(url));
  const retry = new URL(response.headers.get("location")!);
  expect(retry.searchParams.get("next")).toBe("/dashboard?femaleReview=older");
  expect(retry.searchParams.get("error")).toBe("missing");
  expect(retry.toString()).not.toContain("private-secret"); expect(mocks.mutation).not.toHaveBeenCalled();
});

test("unregistered login requests retain the generic response and send no mail", async () => {
  const { t } = await fixture("email", false, false, false);
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const response = await loginPOST(new NextRequest("https://synthetic.invalid/api/applicant/login", { method: "POST", body: JSON.stringify({ email: "absent@example.invalid", next: "/dashboard?femaleReview=private" }) }));
  expect(await response.json()).toEqual({ success: true }); expect(mocks.send).not.toHaveBeenCalled();
});

test("a fresh magic login cannot revive a reset requested submission", async () => {
  const { t, id } = await fixture("platform_submission", false, true, false);
  await t.mutation(api.interestTestReset.reset, { adminSecret: secret, id, confirmTest: true, reason: "Synthetic reset before reauthentication" });
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const verified = await verifyGET(new NextRequest(await requestMagicLink("brother@example.invalid", `/me?connection=${id}`)));
  mocks.session.mockResolvedValue(hashToken(verified.cookies.get(applicantSessionCookie)!.value));
  expect((await GET(new NextRequest(`https://synthetic.invalid/api/applicant/me?connection=${id}`))).status).toBe(404);
});


test("real sister projection moves at actual share before target acceptance", async () => {
 const {interestCategories} = await import("@/lib/interest-categories");
 const {t,id} = await fixture("platform_submission",true,false,false);
 const categories=async()=>{
  const dashboard=await t.query(api.applicantInterests.getDashboard,{sessionHash:"sister"});
  const reviews=await t.query(api.femaleInterestWorkflow.getDashboard,{sessionHash:"sister"});
  return {reviews,...interestCategories(dashboard.outbound,dashboard.privateDocumented,reviews)};
 };
 expect((await categories()).privateDocumented.map(row=>row.interestId)).toEqual([id]);
 await t.mutation(api.interests.updateAdminStatus,{adminSecret:secret,id,adminStatus:"requested"});
 expect((await categories()).outbound).toHaveLength(0);
 await t.mutation(api.femaleInterestWorkflow.createReview,{adminSecret:secret,interestId:id,reviewTokenHash:"a".repeat(64)});
 const shared=await categories();
 expect(shared.outbound.map(row=>row.interestId)).toEqual([id]);
 expect(shared.privateDocumented).toHaveLength(0);
 expect(shared.reviews[0]).toMatchObject({ownDecision:"pending",ownAction:null,canView:true});
 expect(shared.outbound[0].counterparty?.shareableBio).toBeNull();
 expect(shared.outbound[0].counterparty?.email).toBeNull();
 await t.mutation(api.femaleInterestWorkflow.respond,{sessionHash:"brother",interestId:id,decision:"accept"});
 expect((await categories()).outbound.map(row=>row.interestId)).toEqual([id]);
 await t.mutation(api.femaleInterestWorkflow.confirm,{sessionHash:"sister",interestId:id,confirmed:true,confirmationAcknowledged:true});
 expect((await t.run(ctx=>ctx.db.get(id)))!.matchId).toBeUndefined();
 await t.mutation(api.femaleInterestWorkflow.brotherFinal,{sessionHash:"brother",interestId:id,approved:true,confirmationAcknowledged:true});
 const matchId=(await t.run(ctx=>ctx.db.get(id)))!.matchId!;
 await t.mutation(api.matches.updateStatus,{adminSecret:secret,id:matchId,status:"contact_shared"});
 expect((await categories()).outbound[0].counterparty?.email).toBe("brother@example.invalid");
 await t.mutation(api.matches.setPausedForApplicant,{ decisionNote: "Synthetic decision reason",sessionHash:"sister",interestId:id,paused:true});
 expect((await categories()).outbound[0].paused).toBe(true);
 await t.run(ctx=>ctx.db.patch(id,{status:"withdrawn"}));
 expect((await categories()).outbound).toHaveLength(0);
 await t.run(ctx=>ctx.db.patch(id,{status:"closed",testReset:{actor:"admin",reason:"Synthetic reset",at:Date.now()}}));
 expect((await categories()).outbound).toHaveLength(0);
});

for (const damage of ["closed-flow", "declined-flow", "missing-flow", "wrong-flow", "missing-match", "closed-match", "declined-match", "reset-match", "wrong-match"] as const) test("3955 every serialized row withholds name: " + damage, async () => {
 const f=await fixture("platform_submission",false,false,true);
 await f.t.run(async ctx=>{
  const flow=(await ctx.db.query("interestFlows").withIndex("by_interestId",q=>q.eq("interestId",f.id)).unique())!;
  if(damage==="closed-flow"||damage==="declined-flow") await ctx.db.patch(flow._id,{flowStatus:damage==="closed-flow"?"closed":"declined"});
  if(damage==="missing-flow") await ctx.db.delete(flow._id);
  if(damage==="wrong-flow") await ctx.db.patch(flow._id,{toRegistrationId:f.maleId});
  if(damage==="missing-match") await ctx.db.delete(f.matchId);
  if(damage==="closed-match"||damage==="declined-match") await ctx.db.patch(f.matchId,{status:damage==="closed-match"?"closed":"declined"});
  if(damage==="reset-match") await ctx.db.patch(f.matchId,{testResetAt:Date.now()});
  if(damage==="wrong-match") await ctx.db.patch(f.matchId,{femaleRegistrationId:f.maleId});
 });
 const dashboard=await f.t.query(api.applicantInterests.getDashboard,{sessionHash:"brother"});
 expect(dashboard.outbound[0].counterparty).not.toHaveProperty("name");
 expect(dashboard.outbound[0].counterparty?.label).toBe("Applicant #73");
 const response=await GET(new NextRequest("https://synthetic.invalid/api/applicant/me"));
 expect(response.status).toBe(200);
 expect((await response.json()).outbound[0].counterparty).not.toHaveProperty("name");
 const targeted=await GET(new NextRequest("https://synthetic.invalid/api/applicant/me?connection="+f.id));
 if(targeted.status===200) expect((await targeted.json()).outbound[0].counterparty).not.toHaveProperty("name");
 else expect(targeted.status).toBe(404);
});

// Real transactional guard -> actual Next route mapping; no synthetic error substitute.
for (const shared of [false, true]) for (const viewer of ["brother", "sister"] as const) for (const activeSide of ["brother", "sister"] as const) for (const pointer of [false, true]) test(
  `4444 conflict shared=${shared} viewer=${viewer} active=${activeSide} pointer=${pointer}`, async () => {
  const { t, id, maleId, femaleId } = await fixture("platform_submission", shared, false, false);
  if (shared) {
    await t.mutation(api.femaleInterestWorkflow.createReview, { adminSecret: secret, interestId: id, reviewTokenHash: "a".repeat(64) });
    await t.mutation(api.femaleInterestWorkflow.respond, { sessionHash: "brother", interestId: id, decision: "accept" });
    if (viewer === "brother") await t.mutation(api.femaleInterestWorkflow.confirm, { sessionHash: "sister", interestId: id, confirmed: true, confirmationAcknowledged: true });
    else await t.mutation(api.femaleInterestWorkflow.brotherFinal, { sessionHash: "brother", interestId: id, approved: true, confirmationAcknowledged: true });
  } else {
    await t.mutation(api.applicantInterests.respondToInbound, { sessionHash: "sister", interestId: id, decision: "accept" });
    await t.mutation(api.applicantInterests.giveFinalApproval, { sessionHash: viewer === "brother" ? "sister" : "brother", interestId: id, approved: true, confirmationAcknowledged: true });
  }
  await t.run(async ctx => {
    const other = await ctx.db.insert("registrations", { name: "DO NOT LEAK OTHER", gender: activeSide === "brother" ? "female" : "male", email: "private-other@example.invalid", age: 30, maritalStatus: "single", education: "College", job: "Test", phone: "PRIVATE-PHONE", status: "approved", createdAt: Date.now() });
    const match = await ctx.db.insert("matches", { maleRegistrationId: activeSide === "brother" ? maleId : other, femaleRegistrationId: activeSide === "sister" ? femaleId : other, status: "contact_shared", interestType: "mutual_interest", initiatedBy: "interest_signal", createdAt: Date.now(), updatedAt: Date.now() });
    if (pointer) await ctx.db.patch(activeSide === "brother" ? maleId : femaleId, { activeMatchId: match });
  });
  const snapshot = () => t.run(async ctx => ({ matches: await ctx.db.query("matches").collect(), flows: await ctx.db.query("interestFlows").collect(), interest: await ctx.db.get(id), events: await ctx.db.query("interestFlowEvents").collect() }));
  const before = await snapshot();
  mocks.session.mockResolvedValue(viewer);
  mocks.mutation.mockImplementation((fn, args) => t.mutation(fn, args));
  const body = shared ? viewer === "brother" ? { action: "brother_final", approved: true, confirmationAcknowledged: true } : { action: "confirm", confirmed: true, confirmationAcknowledged: true } : { action: "final_approval", approved: true, confirmationAcknowledged: true };
  const endpoint = shared ? "female-review" : "interests";
  const response = await (shared ? reviewPOST : interestPOST)(new NextRequest("https://synthetic.invalid/api/applicant/" + endpoint, { method: "POST", headers: { origin: "https://synthetic.invalid" }, body: JSON.stringify({ ...body, interestId: id }) }));
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "This connection cannot become a match while either participant has another active match. Please contact the team for help." });
  expect(await snapshot()).toEqual(before);
  expect(mocks.send).not.toHaveBeenCalled();
});
