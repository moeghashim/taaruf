import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import { EventAudienceEditor, EventAudienceFields, audiencePayload, defaultAudience, matchesAudienceSearch, type AudienceApplicant, type EventAudience } from "./event-audience-editor";

const applicants: AudienceApplicant[] = [
  { _id: "synthetic-one" as Id<"registrations">, name: "Amina Example", publicApplicantNumber: 7733 },
  { _id: "synthetic-two" as Id<"registrations">, name: "Omar Example" },
];
function render(value: EventAudience, rows: AudienceApplicant[] | undefined = applicants, disabled = false) {
  return renderToStaticMarkup(createElement(EventAudienceFields, { value, applicants: rows, disabled, onChange: () => {} }));
}
describe("event audience", () => {
  test("existing-participant removal is allowed and preserves historical records", () => {
    const html = renderToStaticMarkup(createElement(EventAudienceEditor, { event: { _id: "synthetic-event" as Id<"events"> }, onSave: async () => {} }));
    expect(html).toContain("You can remove access for existing participants.");
    expect(html).toContain("only by its reference number, without its name or details");
    expect(html).toContain("Previously delivered emails are unchanged");
    expect(html).toContain("does not cancel enrollment, issue refunds, or delete");
    expect(html).not.toContain("requires review");
  });
  test("legacy/default audience is preserved and stale selections are not submitted", () => {
    expect(defaultAudience()).toEqual({ visibility: "default", selectedApplicantIds: [] });
    expect(audiencePayload({ visibility: "default", selectedApplicantIds: [applicants[0]._id] })).toEqual(defaultAudience());
    const html = render(defaultAudience());
    expect(html).toContain("Default audience");
    expect(html).not.toContain("Find applicants");
    expect(html).toContain("Saving does not send invitations");
  });
  test("selected empty explicitly denies all applicants but retains admin access", () => {
    const value = { visibility: "selected", selectedApplicantIds: [] } as EventAudience;
    expect(audiencePayload(value)).toEqual(value);
    expect(render(value)).toContain("No applicants can access this event. Admins still can.");
  });
  test("uses stable registration IDs, deduplicates, and never substitutes public numbers", () => {
    expect(audiencePayload({ visibility: "selected", selectedApplicantIds: [applicants[0]._id, applicants[0]._id] }).selectedApplicantIds).toEqual(["synthetic-one"]);
  });
  test("search supports name, public number, #number and profile ID", () => {
    for (const search of [" AMINA ", "7733", "#7733", "synthetic-one"]) expect(matchesAudienceSearch(applicants[0], search)).toBe(true);
    expect(matchesAudienceSearch(applicants[1], "7733")).toBe(false);
  });
  test("selected count, remove controls and available results have accessible labels", () => {
    const html = render({ visibility: "selected", selectedApplicantIds: [applicants[0]._id] });
    expect(html).toContain("1 selected");
    expect(html).toContain('aria-label="Remove #7733 · Amina Example"');
    expect(html).not.toContain('aria-label="Add #7733');
    expect(html).toContain('aria-label="Add Applicant number unavailable · Omar Example"');
    expect(html).not.toContain("#2");
  });
  test("missing selected profiles remain visible and removable rather than silently dropped", () => {
    const html = render({ visibility: "selected", selectedApplicantIds: ["deleted-profile" as Id<"registrations">] });
    expect(html).toContain("Applicant ID: deleted-profile");
    expect(html).toContain('aria-label="Remove Applicant ID: deleted-profile"');
  });
  test("empty results and busy controls render safely", () => {
    const html = render({ visibility: "selected", selectedApplicantIds: [] }, [], true);
    expect(html).toContain('fieldset disabled=""');
    expect(html).toContain("No unselected applicants match");
  });
  test("large result lists are bounded with search guidance", () => {
    const rows = Array.from({ length: 35 }, (_, i) => ({ ...applicants[0], _id: ("synthetic-" + i) as Id<"registrations"> }));
    const html = render({ visibility: "selected", selectedApplicantIds: [] }, rows);
    expect(html).toContain("Showing 30 of 35 applicants");
    expect(html.match(/aria-label="Add /g)).toHaveLength(30);
  });
});

// Oracle: Layla's applicant-picker wording request; count unselected search results, not matchmaking connections.
describe("applicant picker result-count copy", () => {
  test.each([[1, "1 applicant available"], [2, "2 applicants available"], [30, "30 applicants available"], [31, "Showing 30 of 31 applicants. Refine your search to find an applicant."], [382, "Showing 30 of 382 applicants. Refine your search to find an applicant."]])("renders dynamic count for %i results", (count, expected) => {
    const rows = Array.from({ length: count as number }, (_, i) => ({ _id: ("synthetic-" + i) as Id<"registrations">, name: "Applicant " + i }));
    const html = render({ visibility: "selected", selectedApplicantIds: [] }, rows);
    expect(html).toContain(expected);
    expect(html).not.toContain(" matches. Refine");
  });
  test("selected applicants are excluded from the available count", () => {
    expect(render({ visibility: "selected", selectedApplicantIds: [applicants[0]._id] })).toContain("1 applicant available");
  });
  test("empty results retain search guidance", () => {
    expect(render({ visibility: "selected", selectedApplicantIds: [] }, [])).toContain("No unselected applicants match. Try another name or number.");
  });
});
