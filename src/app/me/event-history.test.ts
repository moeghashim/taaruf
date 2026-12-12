// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({ stateIndex: 0, restricted: false, logisticsRestricted: false, fresh: true, history: [] as Record<string, unknown>[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: (initial: unknown) => {
    const index = fixture.stateIndex++;
    if (index === 0) return [{ applicant: { name: "Synthetic Applicant", gender: "male", status: "approved", applicantNumber: 99001, profileCompletionStatus: "complete", hasPhotos: false }, inbound: [], outbound: [], privateDocumented: [], history: [], canSubmitInterest: false, interestSubmissionLimit: 3, interestSubmissionEventId: null, interestSubmissions: [], eventLogisticsRestricted: fixture.restricted }, vi.fn()];
    if (index === 4) return [{ upcoming: [], history: fixture.history, logisticsRestricted: fixture.logisticsRestricted }, vi.fn()];
    if (index === 18) return [fixture.fresh, vi.fn()];
    return actual.useState(initial);
  } };
});
vi.mock("@/components/applicant/private-decision-prompt", () => ({ usePrivateDecisionPrompt: () => ({ request: async (body: unknown) => body, dialog: null, completed: () => {} }) }));
vi.mock("@/components/applicant/support-ribbon", () => ({ SupportRibbon: () => null }));
import ApplicantDashboardPage from "./page";
const row = () => ({ _id: "synthetic-owned-registration", event: null, eventReference: "Event #812", canWithdraw: true, registrationStatus: "waitlisted", confirmationStatus: "not_confirmed", attendanceStatus: "not_checked_in" });
function renderHistory() {
  const html = renderToStaticMarkup(createElement(ApplicantDashboardPage));
  const start = html.indexOf("<h4>Event history</h4>");
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</section>", start));
}
beforeEach(() => { fixture.stateIndex = 0; fixture.restricted = false; fixture.logisticsRestricted = false; fixture.fresh = true; fixture.history = [row()]; });
test("removed access keeps owned statuses and withdrawal, showing only the server event reference", () => {
  // Extra legacy snapshot fields must never be rendered or linked.
  fixture.history = [{ ...row(), title: "Private gathering", location: "Secret hall", eventCode: "secret-code", selectedApplicantIds: ["secret-allowlist"], eventTitle: "Stale title" }];
  const html = renderHistory();
  expect(html).toContain("<h4>Event #812</h4>");
  expect(html).toContain("Waitlisted");
  expect(html).toContain("Details unavailable");
  expect(html).toMatch(/<button[^>]*>Withdraw<\/button>/);
  expect(html).not.toContain('disabled=""');
  for (const secret of ["Private gathering", "Secret hall", "secret-code", "secret-allowlist", "Stale title", "synthetic-owned-registration", "href="]) expect(html).not.toContain(secret);
});
for (const restriction of ["restricted", "logisticsRestricted"] as const) test(restriction + " masks cached event details but retains safe reference", () => {
  fixture[restriction] = true;
  fixture.history = [{ ...row(), event: { title: "Private gathering", startsAt: 2000000000000, location: "Secret hall" } }];
  const html = renderHistory();
  expect(html).toContain("Event #812");
  for (const secret of ["Private gathering", "Secret hall", "2033"]) expect(html).not.toContain(secret);
});
test("missing legacy reference never synthesizes a number from record IDs or list position", () => {
  fixture.history = [{ ...row(), eventReference: undefined }];
  const html = renderHistory();
  expect(html).toContain("<h4>Event registration</h4>");
  expect(html).not.toContain("Event #");
  expect(html).not.toContain("synthetic-owned-registration");
});
test("withdrawal requires server permission and fresh event state", () => {
  fixture.fresh = false;
  expect(renderHistory()).toMatch(/<button[^>]*disabled=""[^>]*>Withdraw<\/button>/);
  fixture.stateIndex = 0;
  fixture.history = [{ ...row(), canWithdraw: false, registrationStatus: "withdrawn" }];
  expect(renderHistory()).not.toMatch(/>Withdraw<\/button>/);
});
test("authorized event history retains existing title and logistics", () => {
  fixture.history = [{ ...row(), event: { title: "Visible gathering", startsAt: 1000000000000, location: "Visible hall" } }];
  const html = renderHistory();
  expect(html).toContain("Visible gathering");
  expect(html).toContain("Visible hall");
  expect(html).not.toMatch(/>Withdraw<\/button>/);
});
