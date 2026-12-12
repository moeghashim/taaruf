// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import schema from "../../convex/schema";
import { modules } from "../../convex/test.setup";

const { query, mutation } = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn() }));
vi.mock("@/lib/convex", () => ({ getConvexClient: () => ({ query, mutation }) }));
import Home from "./page";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-01T00:00:00Z"));
});
afterEach(() => { vi.useRealTimers(); });

for (const femaleWaitlisted of [false, true]) {
  for (const maleWaitlisted of [false, true]) {
    test(`60/60 event shows status, never remaining counts (sisters waitlist=${femaleWaitlisted}, brothers waitlist=${maleWaitlisted})`, async () => {
      const t = convexTest(schema, modules);
      await t.run(async ctx => {
        const eventId = await ctx.db.insert("events", {
          title: "1 Plus1 Match Workshop", eventCode: "nov26", location: "ROIC",
          startsAt: Date.UTC(2026, 10, 14, 18, 45), endsAt: Date.UTC(2026, 10, 14, 21),
          eventMonth: "2026-11", series: "1plus1_match", status: "scheduled",
          femaleCapacity: 60, maleCapacity: 60, createdAt: 1, updatedAt: 1,
        });
        // Independent capacity examples: 44/60 sisters and 21/60 brothers are
        // open; 60/60 is waitlisted. These must render status, never counts.
        for (const gender of ["female", "male"] as const) {
          const count = gender === "female" ? (femaleWaitlisted ? 60 : 44) : (maleWaitlisted ? 60 : 21);
          for (let i = 0; i < count; i++) {
            const registrationId = await ctx.db.insert("registrations", {
              name: "Synthetic", age: 30, gender, maritalStatus: "single", education: "College",
              job: "Test", email: `${gender}-${i}@example.invalid`, phone: "555", status: "approved", createdAt: 1,
            });
            await ctx.db.insert("eventRegistrations", {
              eventId, registrationId, gender, registrationStatus: "approved",
              confirmationStatus: "confirmed", attendanceStatus: "not_checked_in",
              eligibilityStatus: "approved_member", createdAt: 1, updatedAt: 1,
            });
          }
        }
      });
      query.mockImplementation((fn, args) => t.query(fn, args));
      mutation.mockImplementation((fn, args) => t.mutation(fn, args));
      const html = renderToStaticMarkup(await Home());
      expect(html).toContain(`Sisters ${femaleWaitlisted ? "waitlist" : "open"}`);
      expect(html).toContain(`Brothers ${maleWaitlisted ? "waitlist" : "open"}`);
      expect(html).not.toMatch(/(?:Sisters|Brothers)\s*\d|(?:16|39|60) (?:open|available|spots)/);
      expect(html).not.toContain("femaleAvailable");
      expect(html).not.toContain("maleAvailable");
      expect(html).toContain('/register/nov26');
      expect(html).toContain("Apply to attend");
      expect(html).toContain("Already registered");
      expect(html).toContain('href="/login"');
      expect(html).toContain("1 Plus1 Match Workshop");
      expect(html).toContain("Saturday, November 14 at 12:45 PM CST");
      expect(html).toContain("ROIC");
      // The internal routing code remains in the URL, never visible as a date-like badge.
      expect(html.replace(/<[^>]*>/g, "")).not.toContain("nov26");
    });
  }
}
