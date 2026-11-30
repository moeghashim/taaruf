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
    await page.goto("/me#applicant-interests");
    const reminder = page.locator("#applicant-interests .portal-next");
    await expect(reminder).toHaveText("Before submitting or responding to an interest, please read the Information tab to understand the matching process.");
    const infoLink = reminder.getByRole("link", {name:"Information tab",exact:true});
    await expect(infoLink).toHaveAttribute("href", "#information");
    await infoLink.focus(); await expect(infoLink).toBeFocused();
    await page.screenshot({path:testInfo.outputPath("reminder.png"),fullPage:true});
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#information$/);
    await page.goBack(); await expect(reminder).toBeVisible();
    await expect(page).toHaveURL(/#applicant-interests$/);
    await infoLink.click();
    await expect(page).toHaveURL(/#information$/);
    const nav = page.getByRole("navigation", {name:"Applicant pages"});
    const guide = page.getByRole("article", {name:"Your guide to matching"});
    await expect(guide).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveText("Information");
    // Existing streaming metadata can overwrite the client title on direct load.
    await expect(page.getByRole("heading", {name:"Information",exact:true})).toBeVisible();
    await expect(guide.getByRole("heading",{level:3})).toHaveCount(6);
    await expect(guide.locator("section").first().locator("p").first()).toHaveText("After checking-in into an event, and under Applicant Interests, enter the Applicant number, confirm that the first name is correct, and select Submit interest. You can submit up to three interests per event. Follow the eligibility instructions and available slots shown in your portal.");
    await expect(guide).toContainText("only one active match at a time");
    await expect(guide).toContainText("up to three interests per event");
    await expect(guide).toContainText(gender === "female" ? "Private Documented Interests" : "Outbound Interests");
    const words = (await guide.innerText()).trim().split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(350);
    expect(words).toBeLessThanOrEqual(550);
    await expect(guide).toContainText("Accepting is not a final decision.");
    const fonts = await guide.evaluate(el => ({ body: getComputedStyle(el).fontFamily, shell: getComputedStyle(el.closest("[data-admin]")!).fontFamily, heading: getComputedStyle(el.querySelector("h3")!).fontFamily, existing: getComputedStyle(document.querySelector(".page-head h1")!).fontFamily }));
    expect(fonts.body).toBe(fonts.shell);
    expect(fonts.heading).toContain("Cormorant");
    expect(fonts.existing).toContain("Cormorant");
    await expect(guide).not.toContainText("lifetime");
    const mail = guide.getByRole("link",{name:"1plus1@plus1htx.org"});
    await expect(mail).toHaveAttribute("href","mailto:1plus1@plus1htx.org");
    await page.keyboard.press("Tab"); // Restore keyboard modality after testing pointer activation.
    await mail.focus(); await expect(mail).toBeFocused();
    expect(await mail.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:testInfo.outputPath("information.png"),fullPage:true});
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
  });
