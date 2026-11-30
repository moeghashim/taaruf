import { test, expect } from "@playwright/test";
const origin = process.env.PORTAL_BASE || "http://127.0.0.1:3708";
test.use({ baseURL: origin, serviceWorkers: "block" });
for (const width of [320, 390, 1280]) for (const gender of ["male", "female"]) test(
  "Information navigation and copy " + width + " " + gender, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const writes: string[] = [];
    await page.routeWebSocket("**/*", socket => socket.close());
    await page.route("**/*", route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (request.method() !== "GET") { writes.push(url.pathname); return route.fulfill({status:403,json:{}}); }
      const eligibility = {canSubmitInterest:false,interestSubmissionLimit:3,interestSubmissions:[]};
      if (url.pathname === "/api/applicant/me") return route.fulfill({json:{applicant:{name:"Synthetic Applicant",gender,status:"approved",applicantNumber:999,profileCompletionStatus:"completed"},inbound:[],outbound:[],privateDocumented:[],...eligibility}});
      if (url.pathname === "/api/applicant/profile") return route.fulfill({json:{registration:{name:"Synthetic Applicant",gender,email:"synthetic@example.invalid",dateOfBirth:"1996-05-14",education:"bachelor",ethnicity:"Synthetic",imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}});
      if (url.pathname === "/api/applicant/events") return route.fulfill({json:{upcoming:[],history:[],eligibleInterestEvents:[]}});
      if (url.pathname === "/api/applicant/interest-eligibility") return route.fulfill({json:eligibility});
      if (url.pathname === "/api/applicant/female-review") return route.fulfill({json:{page:[],isDone:true,continueCursor:""}});
      if (url.pathname === "/api/applicant/matchmaker") return route.fulfill({json:{optedIn:false,matches:[]}});
      return route.fulfill({status:404,json:{error:"Unmocked API blocked"}});
    });
    await page.goto("/me#information");
    const nav = page.getByRole("navigation", {name:"Applicant pages"});
    const guide = page.getByRole("article", {name:"Your guide to matching"});
    await expect(guide).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveText("Information");
    // Existing streaming metadata can overwrite the client title on direct load.
    await expect(page.getByRole("heading", {name:"Information",exact:true})).toBeVisible();
    await expect(guide.getByRole("heading",{level:3})).toHaveCount(6);
    await expect(guide).toContainText("only one active match at a time");
    await expect(guide).toContainText("up to three interests per event");
    await expect(guide).toContainText(gender === "female" ? "Private Documented Interests" : "Outbound Interests");
    await expect(guide).toContainText("You can withdraw up to three times per event.");
    await expect(guide).toContainText("A match is created only when both of you give your final approvals and the admin team reviews it.");
    await expect(guide).toContainText("their profile will be removed from your portal and you will be informed of their decline.");
    await expect(guide).toContainText(gender === "female" ? "You can withdraw an interest as long as the admin has not approved your interest." : "You can withdraw an interest as long as the other applicant hasn't responded yet.");
    await expect(guide).toContainText("select Accept to unlock their full bio.");
    const words = (await guide.innerText()).trim().split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(350);
    expect(words).toBeLessThanOrEqual(550);
    await expect(guide).toContainText("Accepting is not a final decision.");
    await page.evaluate(() => document.fonts.ready);
    const loadedFonts = await page.evaluate(() => Array.from(document.fonts).map(f => ({family:f.family,status:f.status})));
    expect(loadedFonts.some(f=>f.family === "Inter Tight" && f.family.includes("Fallback") === false && f.status==="loaded")).toBe(true);
    await testInfo.attach("loaded-fonts", {body:JSON.stringify(loadedFonts,null,2),contentType:"application/json"});
    const fonts = await guide.evaluate(el => ({ body: getComputedStyle(el).fontFamily, shell: getComputedStyle(el.closest("[data-admin]")!).fontFamily, heading: getComputedStyle(el.querySelector("h3")!).fontFamily, existing: getComputedStyle(document.querySelector(".page-head h1")!).fontFamily }));
    expect(fonts.body).toBe(fonts.shell);
    expect(fonts.heading).toContain("Cormorant");
    expect(fonts.existing).toContain("Cormorant");
    await expect(guide).not.toContainText("lifetime");
    const mail = guide.getByRole("link",{name:"1plus1@plus1htx.org"});
    await expect(mail).toHaveAttribute("href","mailto:1plus1@plus1htx.org");
    await mail.focus(); await expect(mail).toBeFocused();
    expect(await mail.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:testInfo.outputPath("information.png"),fullPage:true});
    await testInfo.attach("rendered-information", {body:await guide.innerText(),contentType:"text/plain"});
    await testInfo.attach("rendered-typography", {body:JSON.stringify(fonts,null,2),contentType:"application/json"});
    await nav.getByRole("link",{name:"My Profile",exact:true}).click();
    await page.getByLabel("Ethnicity",{exact:false}).fill("Unsaved synthetic change");
    await nav.getByRole("link",{name:"Information",exact:true}).focus();
    await page.keyboard.press("Enter");
    await expect(guide).toBeVisible();
    await expect(page.getByText("Your unsaved profile changes are kept here.",{exact:false})).toBeVisible();
    await page.goBack(); await expect(page.getByLabel("Ethnicity",{exact:false})).toHaveValue("Unsaved synthetic change");
    await page.goForward(); await expect(guide).toBeVisible();
    await nav.getByRole("link",{name:"Matchmaker Matching",exact:true}).click();
    await expect(page.getByText("No matchmaker introductions yet")).toBeVisible();
    await expect(guide).toHaveCount(0);
    for (const hash of ["#events","#inbound-interests","#outbound-interests","#private-documented-interests"]) {
      await page.goto("/me"+hash);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(hash === "#events" ? "Overview" : "Applicant Interests");
    }
    await page.goto("/me?connection=synthetic#information"); await expect(guide).toBeVisible();
    expect(writes).toEqual([]);
    await testInfo.attach("ui-observations",{body:JSON.stringify({width,gender,words,unsavedDraftRetained:true,keyboardNavigation:true,historyNavigation:true,legacyHashNavigation:true,explicitInformationOverridesConnection:true,writes},null,2),contentType:"application/json"});
  });
