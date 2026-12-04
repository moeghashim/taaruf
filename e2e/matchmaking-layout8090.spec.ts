import { test, expect } from "@playwright/test";
const origin = process.env.PORTAL_BASE || "http://127.0.0.1:3809";
test.use({ baseURL: origin, serviceWorkers: "block" });
for (const width of [320, 390, 768, 1200]) for (const populated of [false, true]) {
  test("responsive preferences " + width + " " + (populated ? "introductions" : "empty"), async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const writes: unknown[] = [];
    let optedIn = true, suppressed = false;
    const long = "SyntheticLongUnbrokenValue".repeat(12);
    await page.routeWebSocket("**/*", socket => socket.close());
    await page.route("**/*", route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return request.method() === "GET" ? route.continue() : route.abort();
      if (url.pathname === "/api/applicant/matchmaker") {
        if (request.method() === "POST") {
          const body = request.postDataJSON(); writes.push(body);
          if (body.action === "consent") optedIn = body.optedIn;
          if (body.action === "emails") suppressed = body.suppressed;
          return route.fulfill({json:{ok:true}});
        }
        return route.fulfill({json:{optedIn,matchingEmailSuppressed:suppressed,emailEnabled:!suppressed,consentUpdatedAt:1796350000000,matches:populated ? [{_id:"synthetic",status:"presented",presentedAt:1796350000000,contactShared:false,canWithdraw:true,canApprove:true,myApproval:false,partner:{publicApplicantNumber:999,age:30,education:"Bachelor’s degree",job:"Synthetic occupation",ethnicity:"Synthetic",maritalStatus:"Never married",shareableBio:long,spouseRequirement1:long,images:[]}}] : []}});
      }
      if (request.method() !== "GET") return route.abort();
      const eligibility = {canSubmitInterest:false,interestSubmissionLimit:3,interestSubmissions:[]};
      if (url.pathname === "/api/applicant/me") return route.fulfill({json:{applicant:{name:"Synthetic Applicant",gender:"male",status:"approved",applicantNumber:999,profileCompletionStatus:"completed"},inbound:[],outbound:[],privateDocumented:[],...eligibility}});
      if (url.pathname === "/api/applicant/profile") return route.fulfill({json:{registration:{name:"Synthetic Applicant",gender:"male",email:"synthetic@example.invalid",dateOfBirth:"1996-05-14",education:"bachelor",ethnicity:"Synthetic",imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}});
      if (url.pathname === "/api/applicant/events") return route.fulfill({json:{upcoming:[],history:[],eligibleInterestEvents:[]}});
      if (url.pathname === "/api/applicant/interest-eligibility") return route.fulfill({json:eligibility});
      if (url.pathname === "/api/applicant/female-review") return route.fulfill({json:{page:[],isDone:true,continueCursor:""}});
      return route.fulfill({status:404,json:{error:"Unmocked API blocked"}});
    });
    await page.goto("/me#matchmaker-matching");
    const panel = page.locator("#matchmaker-matching");
    const consent = panel.getByRole("checkbox",{name:"I would like to be considered for background matchmaking."});
    const emails = panel.getByRole("checkbox",{name:"Email me about matchmaker suggestions and opt-in reminders"});
    await expect(consent).toBeChecked(); await expect(emails).toBeChecked();
    await expect(panel.getByRole("article")).toHaveCount(populated ? 1 : 0);
    if (!populated) await expect(panel.getByRole("heading",{name:"No matchmaker introductions yet"})).toBeVisible();
    const geometry = await panel.evaluate(el => {
      const prefs = el.querySelector(".matchmaking-preferences")!;
      return {width:prefs.getBoundingClientRect().width,paragraphs:Array.from(prefs.querySelectorAll(":scope > p")).map(p => ({width:p.getBoundingClientRect().width,maxWidth:getComputedStyle(p).maxWidth})),labels:Array.from(el.querySelectorAll(".matchmaking-preference")).map(label => {
        const input = label.querySelector("input")!.getBoundingClientRect();
        const span = label.querySelector("span")!.getBoundingClientRect();
        return {height:label.getBoundingClientRect().height,input:input.toJSON(),span:span.toJSON()};
      })};
    });
    for (const p of geometry.paragraphs) { expect(p.maxWidth).toBe("none"); expect(p.width).toBe(geometry.width); }
    for (const label of geometry.labels) {
      expect(label.height).toBeGreaterThanOrEqual(44);
      expect(label.input.width).toBe(18);
      expect(Math.abs(label.input.y-label.span.y)).toBeLessThanOrEqual(5);
    }
    expect(geometry.labels[0].input.x).toBe(geometry.labels[1].input.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await panel.screenshot({path:testInfo.outputPath("panel.png")});
    await consent.focus(); await page.keyboard.press("Space"); await expect(consent).not.toBeChecked();
    await expect(consent).toBeEnabled(); await consent.focus(); await page.keyboard.press("Tab"); await expect(emails).toBeFocused();
    expect(await emails.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.keyboard.press("Space"); await expect(emails).not.toBeChecked();
    await expect(emails).toBeEnabled();
    expect(writes).toEqual([{action:"consent",optedIn:false},{action:"emails",suppressed:true}]);
    await expect(panel.getByText("We’ll email you when the matchmaking team presents a match for you to review.")).toHaveCount(0);
    await page.reload(); await expect(consent).not.toBeChecked(); await expect(emails).not.toBeChecked();
  });
}
