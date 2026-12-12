import { expect, test, type Page } from "@playwright/test";
const origin = "http://127.0.0.1:3759";
async function fixture(page: Page, gender = "male") {
 const state = { exhausted: false, holdEvents: false, releaseEvents: null as null | (() => void), count: 0, account: 7579, event: "event-a", fail: false, refreshFail: false, charged: true, writes: [] as Record<string, unknown>[] };
 await page.routeWebSocket("**/*", socket => socket.close());
 await page.route("**/*", async route => {
  const request = route.request(), url = new URL(request.url());
  if (url.origin !== origin) return route.abort();
  if (!url.pathname.startsWith("/api/")) return route.continue();
  if (request.method() !== "GET") {
   if (url.pathname !== "/api/applicant/interests") return route.abort();
   state.writes.push(request.postDataJSON());
   if (state.fail) return route.fulfill({ status: 500, json: { error: "Synthetic withdrawal failed" } });
   state.count++; return route.fulfill({ json: { success: true } });
  }
  if (url.pathname.endsWith("/events") && state.count && state.holdEvents) await new Promise<void>(resolve => { state.releaseEvents = resolve; });
  const eligibility = { canSubmitInterest: false, interestSubmissionEventId: state.event, eventWithdrawalLimit: 3, eventWithdrawalCount: state.count, eventWithdrawalsRemaining: 3 - state.count };
  if (url.pathname.endsWith("/me")) {
   if (state.refreshFail && state.count) return route.fulfill({ status: 500, json: { error: "Synthetic refresh failure" } });
   const rows = ["one", "two", "three"].slice(state.count).map(interestId => ({ interestId, direction: gender === "female" ? "private" : "outbound", status: "in_progress", flowStatus: "in_progress", visibility: gender === "female" ? "internal_only" : "admin_actionable", canWithdraw: true, withdrawalCount: state.count, withdrawalLimit: 3, withdrawalsRemaining: state.exhausted ? 0 : 3-state.count, ownFinalApproval: "pending", counterparty: { label: "Synthetic counterpart", age: 30, gender: gender === "male" ? "female" : "male", imageUrls: [], fullProfileVisible: true } }));
   return route.fulfill({ json: { ...eligibility, applicant: { applicantNumber: state.account, name: "Synthetic Applicant", gender, status: "approved", profileCompletionStatus: "completed" }, inbound: [], outbound: gender === "male" ? rows : [], privateDocumented: gender === "female" ? rows : [], interestSubmissionLimit: 3, interestSubmissions: state.charged ? rows.map(row => ({ interestId: row.interestId, status: "submitted" })) : [] } });
  }
  return route.fulfill({ json: url.pathname.endsWith("/profile") ? { registration: { name: "Synthetic Applicant", gender, imageUrls: [], imageStorageIds: [], interestSubmissionNumbers: [] } } : url.pathname.endsWith("/events") ? { upcoming: [], history: [] } : url.pathname.endsWith("/female-review") ? { page: [], isDone: true, continueCursor: "" } : url.pathname.endsWith("/matchmaker") ? { matches: [], optedIn: true } : eligibility });
 });
 return state;
}
async function select(page: Page, id: string) {
 await page.evaluate(id => { history.pushState({}, "", "/me?connection=" + id + "#applicant-interests"); dispatchEvent(new PopStateEvent("popstate")); }, id);
}
for (const gender of ["male", "female"]) for (const width of [390, 1440]) test(gender + " " + width + " transient updated yellow receipt", async ({ page }, info) => {
 await page.setViewportSize({ width, height: 1000 }); const state = await fixture(page, gender);
 page.on("dialog", dialog => dialog.accept()); await page.goto("/me?connection=one#applicant-interests");
 await expect(page.getByText(/Withdrawals for/)).toHaveCount(0);
 const ribbon = page.getByTestId("withdrawal-ribbon"); await expect(ribbon).toHaveCount(0);
 for (const [index, id] of ["one", "two"].entries()) {
  if (index) await select(page, id);
  await page.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(ribbon).toContainText(index ? "2 of 3 used · 1 remaining" : "1 of 3 used · 2 remaining");
  await expect(ribbon).toContainText("Your interest slot has been returned");
 }
 expect(state.writes).toEqual([{ action: "withdraw", interestId: "one" }, { action: "withdraw", interestId: "two" }]);
 await expect(page.getByRole("dialog")).toHaveCount(0);
 expect(await ribbon.evaluate(el => { const style = getComputedStyle(el); return style.backgroundColor; })).toBe("rgb(251, 240, 218)");
 expect(await ribbon.evaluate(el => el.parentElement?.getAttribute("aria-live"))).toBe("polite");
 // WCAG normal-text contrast is the independent readability oracle.
 expect(await ribbon.evaluate(el => {
  const luminance = (color: string) => { const c = color.match(/[0-9.]+/g)!.slice(0, 3).map(Number).map(v => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722; };
  const style = getComputedStyle(el), a = luminance(style.color), b = luminance(style.backgroundColor);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
 })).toBeGreaterThanOrEqual(4.5);
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
 await page.screenshot({ path: info.outputPath("receipt.png"), fullPage: true });
 await page.reload(); await expect(ribbon).toHaveCount(0);
});
test("cancel and failed withdrawal do not announce or refund", async ({ page }) => {
 const state = await fixture(page); await page.goto("/me?connection=one#applicant-interests");
 page.once("dialog", d => d.dismiss()); await page.getByRole("button", { name: "Withdraw", exact: true }).click(); expect(state.writes).toHaveLength(0);
 state.fail = true; page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Withdraw", exact: true }).click();
 await expect(page.getByText("Synthetic withdrawal failed", { exact: true })).toBeVisible(); await expect(page.getByTestId("withdrawal-ribbon")).toHaveCount(0); expect(state.count).toBe(0);
});
test("successful mutation with failed refresh has no speculative receipt", async ({ page }) => {
 const state = await fixture(page); state.refreshFail = true; page.on("dialog", d => d.accept()); await page.goto("/me?connection=one#applicant-interests");
 await page.getByRole("button", { name: "Withdraw", exact: true }).click(); await expect(page.getByText(/Your decision was saved, but the dashboard/)).toBeVisible(); await expect(page.getByTestId("withdrawal-ribbon")).toHaveCount(0); expect(state.count).toBe(1);
});
test("unmetered or other-event row does not borrow current-event budget or promise a charged slot", async ({ page }) => {
 const state = await fixture(page); state.charged = false; page.on("dialog", d => d.accept()); await page.goto("/me?connection=one#applicant-interests");
 await page.getByRole("button", { name: "Withdraw", exact: true }).click(); const ribbon = page.getByTestId("withdrawal-ribbon"); await expect(ribbon).toContainText("Any interest slot charged"); await expect(ribbon).not.toContainText("of 3");
});
for (const scope of ["account", "event"] as const) test(scope + " change invalidates receipt", async ({ page }) => {
 const state = await fixture(page); page.on("dialog", d => d.accept()); await page.goto("/me?connection=one#applicant-interests"); await page.getByRole("button", { name: "Withdraw", exact: true }).click(); await expect(page.getByTestId("withdrawal-ribbon")).toBeVisible();
 if (scope === "account") state.account = 9999; else state.event = "event-b";
 await page.evaluate(() => dispatchEvent(new Event("focus"))); await expect(page.getByTestId("withdrawal-ribbon")).toHaveCount(0);
});

test("newer dashboard refresh wins over a delayed post-action completion", async ({ page }) => {
 const state = await fixture(page); page.on("dialog", d => d.accept()); await page.goto("/me?connection=one#applicant-interests");
 state.holdEvents = true;
 await page.getByRole("button", { name: "Withdraw", exact: true }).click();
 await expect.poll(() => Boolean(state.releaseEvents)).toBe(true);
 state.holdEvents = false;
 await page.evaluate(() => dispatchEvent(new Event("applicant-interest-updated")));
 await expect(page.getByText("Applicant #7579 · Male portal")).toBeVisible();
 state.releaseEvents!();
 await expect(page.getByRole("button", { name: "Withdraw", exact: true })).toBeEnabled();
 await expect(page.getByTestId("withdrawal-ribbon")).toHaveCount(0);
});
test("limit still disables withdrawal with an accessible explanation", async ({ page }) => {
 const state = await fixture(page); state.count = 2; state.exhausted = true; await page.goto("/me?connection=three#applicant-interests");
 // Server-side budget can be exhausted independently of the visible history.
 const button = page.getByRole("button", { name: "Withdraw", exact: true });
 await expect(button).toBeDisabled();
 await expect(button).toHaveAccessibleDescription("You’ve reached the withdrawal limit for this event. This interest cannot be withdrawn.");
 await expect(page.getByText(/Withdrawals for/)).toHaveCount(0);
});
