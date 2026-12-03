// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
const m = vi.hoisted(() => ({ query: vi.fn(), mutation: vi.fn(), session: vi.fn(), receipt: vi.fn(), stripe: vi.fn(), expire: vi.fn() }));
vi.mock("@/lib/convex", () => ({ getConvexClient: () => m }));
vi.mock("convex/browser", () => ({ ConvexHttpClient: class { query = m.query; mutation = m.mutation; } }));
vi.mock("@/lib/applicant-session", () => ({ getApplicantSessionHash: m.session }));
vi.mock("@/lib/event-registration-receipt", () => ({ sendEventReceipt: m.receipt }));
vi.mock("@/lib/photo-upload-server", () => ({ getSignupUploadHash: async () => "synthetic" }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ checkout: { sessions: { create: m.stripe, expire: m.expire } } }) }));
vi.mock("@/components/registration-form", () => ({ RegistrationForm: ({ event }: {event: unknown}) => JSON.stringify(event) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
import Page, { dynamic, revalidate, metadata } from "./register/[eventCode]/page";
import { GET, POST } from "./api/applicant/events/route";
import { POST as checkout } from "./api/create-checkout-session/route";
import { openHomepageEvents } from "@/lib/homepage-events";
const event = { _id: "event", title: "Invitation workshop", eventCode: "private", location: "Private venue", startsAt: 1, endsAt: 2, visibility: "selected" };
const page = () => Page({ params: Promise.resolve({ eventCode: "private" }) });
const post = (body: unknown) => new NextRequest("https://example.invalid", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => { vi.resetAllMocks(); m.session.mockResolvedValue("cookie-hash"); });
test("selected page bridges cookie identity, uses portal, never serializes allowlist", async () => {
 m.mutation.mockResolvedValue({...event, selectedApplicantIds: ["secret-identity"]});
 const html = renderToStaticMarkup(await page());
 expect(m.mutation.mock.calls[0][1]).toEqual({eventCode:"private",sessionHash:"cookie-hash"});
 expect(html).toContain("Invitation workshop"); expect(html).toContain('/me#events'); expect(html).not.toContain("secret-identity");
 expect(dynamic).toBe("force-dynamic"); expect(revalidate).toBe(0); expect(metadata.robots).toEqual({index:false,follow:false});
});
test("anonymous denied and missing pages are indistinguishable", async () => {
 m.session.mockResolvedValue(null); m.mutation.mockResolvedValue(null);
 await expect(page()).rejects.toThrow("NOT_FOUND"); expect(m.mutation.mock.calls[0][1]).toEqual({eventCode:"private"});
});
test("sequential viewers never reuse a selected response", async () => {
 m.mutation.mockResolvedValueOnce(event).mockResolvedValueOnce(null);
 await page(); m.session.mockResolvedValue("other-cookie"); await expect(page()).rejects.toThrow("NOT_FOUND");
 expect(m.mutation.mock.calls[1][1].sessionHash).toBe("other-cookie");
});
test("default form remains available with explicit safe props", async () => {
 m.mutation.mockResolvedValue({...event,visibility:"default",selectedApplicantIds:["secret-identity"]});
 const html=renderToStaticMarkup(await page()); expect(html).toContain("Private venue"); expect(html).not.toContain("secret-identity"); expect(html).not.toContain("Register in your applicant portal");
});
test("homepage excludes selected even if a stale backend list includes them", async () => {
 const lookup=vi.fn(async()=>({})); const publicEvent={eventCode:"public"};
 expect(await openHomepageEvents([{eventCode:"private",visibility:"selected"},publicEvent],lookup)).toEqual([publicEvent]); expect(lookup.mock.calls).toEqual([["public"]]);
});
test("events endpoint is inert cookie-only and no-store", async () => {
 m.mutation.mockResolvedValue({upcoming:[],history:[]});const response=await GET();
 expect(m.mutation.mock.calls[0][1]).toEqual({sessionHash:"cookie-hash"});expect(response.headers.get("cache-control")).toBe("private, no-store");expect(response.headers.get("vary")).toContain("Cookie");expect(m.mutation).toHaveBeenCalledTimes(1);
});
test("events errors remain private and generic", async () => {
 m.mutation.mockRejectedValue(new Error("secret logistics"));let r=await GET();expect(r.headers.get("cache-control")).toContain("no-store");expect(await r.text()).not.toContain("secret");
 m.session.mockResolvedValue(null);r=await GET();expect(r.status).toBe(401);expect(r.headers.get("cache-control")).toContain("no-store");
});
for(const extra of [{sessionHash:"forged"},{applicantId:"other"},{registrationId:"other"}]) test("events reject body identity "+JSON.stringify(extra),async()=>{
 expect((await POST(post({action:"register",eventId:"event",...extra}))).status).toBe(400);expect(m.mutation).not.toHaveBeenCalled();expect(m.receipt).not.toHaveBeenCalled();
});
test("backend denial cannot send event notification",async()=>{
 m.mutation.mockRejectedValue(new Error("Event unavailable"));expect((await POST(post({action:"register",eventId:"event"}))).status).toBe(500);expect(m.receipt).not.toHaveBeenCalled();
});
for(const result of [null,event]) test("private checkout fails before payment or writes "+JSON.stringify(result),async()=>{
 vi.stubEnv("CONVEX_URL","https://example.invalid");m.mutation.mockResolvedValue(result);
 const r=await checkout(post({name:"Synthetic",dateOfBirth:"1996-01-01",gender:"male",maritalStatus:"single",education:"College",job:"Test",email:"synthetic@example.invalid",phone:"synthetic",ethnicity:"Test",prayerCommitment:"always_five",hijabResponse:"no",spouseRequirement1:"one",spouseRequirement2:"two",spouseRequirement3:"three",shareableBio:"Synthetic",photoSharingPermission:"yes",imageStorageIds:["image"],eventCode:"private",sessionHash:"forged",applicantId:"other"}));
 expect(r.status).toBe(404);expect(m.mutation.mock.calls[0][1]).toEqual({eventCode:"private"});expect(m.stripe).not.toHaveBeenCalled();expect(m.mutation).toHaveBeenCalledTimes(1);vi.unstubAllEnvs();
});

for (const cleanupFails of [false, true]) test("admission revocation retires unissued checkout and never returns its URL: " + cleanupFails, async () => {
 vi.stubEnv("CONVEX_URL", "https://example.invalid"); vi.stubEnv("ATTENDANCE_ADMIN_SECRET", "synthetic-admin");
 const log = vi.spyOn(console, "error").mockImplementation(() => {});
 try {
 m.query.mockResolvedValue(null);
 m.stripe.mockResolvedValue({id:"synthetic-checkout",url:"https://payment.example.invalid/private"});
 m.mutation.mockResolvedValueOnce({...event, visibility:"default"}).mockRejectedValue(new Error("Event not found"));
 if(cleanupFails) m.expire.mockRejectedValue(new Error("provider private details"));
 const response = await checkout(post({name:"Synthetic",dateOfBirth:"1996-01-01",gender:"male",maritalStatus:"single",education:"College",job:"Test",email:"synthetic@example.invalid",phone:"synthetic",ethnicity:"Test",prayerCommitment:"always_five",hijabResponse:"no",spouseRequirement1:"one",spouseRequirement2:"two",spouseRequirement3:"three",shareableBio:"Synthetic",photoSharingPermission:"yes",imageStorageIds:["image"],eventCode:"private"}));
 expect(response.ok).toBe(false); expect(m.expire).toHaveBeenCalledWith("synthetic-checkout");
 const body=await response.text(); expect(body).not.toContain("payment.example");expect(body).not.toContain("provider private");
 } finally {log.mockRestore();vi.unstubAllEnvs();}
});
