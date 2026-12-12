import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("./privacy.module.css", () => ({ default: { page: "page", policy: "policy" } }));
import PrivacyPolicyPage from "./page";

// Independent oracle: Layla's complete supplied policy, unchanged. The public
// rendered text is the contract; dropping or rewriting a paragraph must fail.
const approved = readFileSync(new URL("./__fixtures__/approved-policy.md", import.meta.url), "utf8");
const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
describe("published privacy document", () => {
  it("renders every approved word in order, with no substantive additions", () => {
    const html = renderToStaticMarkup(React.createElement(PrivacyPolicyPage));
    const article = html.match(/<article[^>]*>([\s\S]*?)<\/article>/)![1];
    const text = article.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
    const expected = approved.replace(/\[\*\*(.*?)\*\*\]\(mailto:[^)]+\)/g, "$1").replace(/^#{1,2} /gm, "").replace(/^- /gm, "").replace(/\*\*/g, "");
    // Inline markup need not introduce whitespace around punctuation.
    const punctuation = (s: string) => normalize(s).replace(/\s+([:.,])/g, "$1");
    expect(punctuation(text)).toBe(punctuation(expected));
    expect((article.match(/href="mailto:1plus1@plus1htx.org"/g) || []).length).toBe(2);
  });
});
