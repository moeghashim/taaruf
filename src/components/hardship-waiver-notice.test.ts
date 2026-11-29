import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { HardshipWaiverNotice } from "./hardship-waiver-notice";
it("shows the exact conditional email instruction with a real mailto link", () => {
 const html=renderToStaticMarkup(createElement(HardshipWaiverNotice));
 expect(html).toContain('href="mailto:1plus1@plus1htx.org"');
 expect(html.replace(/<[^>]*>/g, "")).toBe("Need a financial hardship waiver? Email 1plus1@plus1htx.org to request one. If you are requesting a waiver, you must email us before we can process your application.");
 expect(html).toContain('role="note"');
});
it("keeps paid checkout unchanged and places notice before payment", () => {
 const source=readFileSync(new URL("./registration-form.tsx",import.meta.url),"utf8");
 expect(source.indexOf("<HardshipWaiverNotice />")).toBeLessThan(source.indexOf('type="submit"'));
 expect(source).toContain("Proceed to payment ($10)");
 expect(source).not.toMatch(/waiverApproved|waiverRequested/);
});
