import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { HardshipWaiverNotice } from "./hardship-waiver-notice";
it("shows the exact conditional email instruction with a real mailto link", () => {
 const html=renderToStaticMarkup(createElement(HardshipWaiverNotice));
 expect(html).toContain('href="mailto:1plus1@plus1htx.org"');
 expect(html.replace(/<[^>]*>/g, "")).toBe("Need a financial hardship waiver? Click ‘Proceed to payment ($10)’ below to create your profile. When Stripe opens, email 1plus1@plus1htx.org so we can process your application accordingly. No other action is required from your end.");
 expect(html).toContain('role="note"');
 expect(html).toContain("<strong>‘Proceed to payment ($10)’</strong>");
 expect(html).toContain("<strong>1plus1@plus1htx.org</strong>");
 expect(html).not.toContain("close it without paying");
});
it("keeps paid checkout unchanged and places notice before payment", () => {
 const source=readFileSync(new URL("./registration-form.tsx",import.meta.url),"utf8");
 expect(source.indexOf("<HardshipWaiverNotice />")).toBeLessThan(source.indexOf('type="submit"'));
 expect(source).toContain("Proceed to payment ($10)");
 expect(source).not.toMatch(/waiverApproved|waiverRequested/);
});

it("persists pending registration before redirecting to payment", () => {
 const source=readFileSync(new URL("../app/api/create-checkout-session/route.ts",import.meta.url),"utf8");
 expect(source).toContain('paymentStatus: "pending"');
 expect(source.indexOf("convexClient.mutation(api.registrations.create")).toBeLessThan(source.indexOf("return NextResponse.json({ url: session.url })"));
});
