import { test, expect } from "@playwright/test";
const origin = "http://127.0.0.1:3809";
const evidence = "~/.no-mistakes/evidence/01M8ZM09X7DK9PW5T5446CZSQN";
test.use({baseURL:origin,serviceWorkers:"block"});
for (const archived of [true,false]) test(archived ? "archived opt-out only and independent emails" : "pending save guard, polling and match interactions", async ({page}) => {
 let optedIn=true,suppressed=false,approved=false,withdrawn=false,holdSave=false,releaseSave: (()=>void)|undefined,reads=0;
 const populated=!archived, writes:unknown[]=[];
 const long="SyntheticLongUnbrokenValue".repeat(12);
 await page.setViewportSize({width:archived ? 320 : 1200,height:900});
    await page.routeWebSocket("**/*", socket => socket.close());
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return request.method() === "GET" ? route.continue() : route.abort();
      if (url.pathname === "/api/applicant/matchmaker") {
        if (request.method() === "POST") {
          if (holdSave) await new Promise<void>(resolve => releaseSave = resolve);
          const body = request.postDataJSON(); writes.push(body);
          if (body.action === "consent") optedIn = body.optedIn;
          if (body.action === "emails") suppressed = body.suppressed;
          if (body.action === "approve") approved = true;
          if (body.action === "withdraw") withdrawn = true;
          return route.fulfill({json:{ok:true}});
        }
        reads++; return route.fulfill({json:{optedIn,matchingEmailSuppressed:suppressed,emailEnabled:!suppressed,consentUpdatedAt:1796350000000,matches:populated ? [{_id:"synthetic",status:withdrawn ? "withdrawn" : "presented",withdrawnAt:withdrawn ? 1796350000000 : undefined,presentedAt:1796350000000,contactShared:false,canWithdraw:!withdrawn,canApprove:!approved,myApproval:approved,partner:{publicApplicantNumber:999,age:30,education:"Bachelor’s degree",job:"Synthetic occupation",ethnicity:"Synthetic",maritalStatus:"Never married",shareableBio:long,spouseRequirement1:long,images:[]}}] : []}});
      }
      if (request.method() !== "GET") return route.abort();
      const eligibility = {canSubmitInterest:false,interestSubmissionLimit:3,interestSubmissions:[]};
      if (url.pathname === "/api/applicant/me") return route.fulfill({json:{applicant:{name:"Synthetic Applicant",gender:"male",status:"approved",applicantNumber:999,profileCompletionStatus:"completed"},inbound:[],outbound:[],privateDocumented:[],...eligibility}});
      if (url.pathname === "/api/applicant/profile") return route.fulfill({json:{registration:{archivedAt:archived ? 1796350000000 : undefined,name:"Synthetic Applicant",gender:"male",email:"synthetic@example.invalid",dateOfBirth:"1996-05-14",education:"bachelor",ethnicity:"Synthetic",imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}});
      if (url.pathname === "/api/applicant/events") return route.fulfill({json:{upcoming:[],history:[],eligibleInterestEvents:[]}});
      if (url.pathname === "/api/applicant/interest-eligibility") return route.fulfill({json:eligibility});
      if (url.pathname === "/api/applicant/female-review") return route.fulfill({json:{page:[],isDone:true,continueCursor:""}});
      return route.fulfill({status:404,json:{error:"Unmocked API blocked"}});
    });

 await page.goto("/me#matchmaker-matching");
 const panel=page.locator("#matchmaker-matching");
 const consent=panel.getByRole("checkbox",{name:"I would like to be considered for background matchmaking."});
 const emails=panel.getByRole("checkbox",{name:"Email me about matchmaker suggestions and opt-in reminders"});
 await expect(consent).toBeChecked(); await expect(emails).toBeChecked();
 if (archived) {
  await expect(panel.getByText("Your profile is archived.",{exact:false})).toBeVisible();
  await consent.click(); await expect(consent).not.toBeChecked(); await expect(consent).toBeDisabled();
  await consent.evaluate((el:HTMLInputElement)=>el.click());
  await expect(emails).toBeEnabled(); await emails.click(); await expect(emails).toBeEnabled();
  await expect(emails).not.toBeChecked();
  expect(writes).toEqual([{action:"consent",optedIn:false},{action:"emails",suppressed:true}]);
  await page.reload(); await expect(consent).toBeDisabled(); await expect(consent).not.toBeChecked();
  await expect(emails).not.toBeChecked();
  await panel.screenshot({path:evidence+"/archived-320.png"});
 } else {
  const article=panel.getByRole("article");
  const geometry=await article.locator('p').evaluateAll(els=>els.map(el=>({maxWidth:getComputedStyle(el).maxWidth,width:el.getBoundingClientRect().width})));
  expect(geometry.every(g=>g.maxWidth!=="none")).toBe(true);
  const preferenceWidth=await panel.locator('.matchmaking-preferences').evaluate(el=>el.getBoundingClientRect().width);
  expect(geometry.some(g=>g.width<preferenceWidth)).toBe(true);
  holdSave=true; await consent.click();
  await expect(consent).toBeDisabled(); await expect(emails).toBeDisabled();
  await emails.evaluate((el:HTMLInputElement)=>el.click());
  await panel.screenshot({path:evidence+"/pending-save-1200.png"});
  holdSave=false; releaseSave!();
  await expect(consent).toBeEnabled(); await expect(consent).not.toBeChecked(); await expect(emails).toBeChecked();
  expect(writes).toEqual([{action:"consent",optedIn:false}]);
  const before=reads; suppressed=true;
  await expect.poll(()=>reads,{timeout:15000}).toBeGreaterThan(before);
  await expect(emails).not.toBeChecked();
  page.on('dialog',dialog=>dialog.accept());
  await panel.getByRole('button',{name:'Agree to this introduction',exact:true}).click();
  await expect(panel.getByRole('button',{name:'You agreed',exact:true})).toBeDisabled();
  await panel.getByRole('button',{name:'Withdraw',exact:true}).click();
  await expect(panel.getByText('You withdrew from this introduction.',{exact:true}).first()).toBeVisible();
  expect(writes).toEqual([{action:"consent",optedIn:false},{action:"approve",matchId:"synthetic"},{action:"withdraw",matchId:"synthetic"}]);
  await expect(consent).not.toBeChecked(); await expect(emails).not.toBeChecked();
  await panel.screenshot({path:evidence+"/withdrawn-1200.png"});
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 console.log(JSON.stringify({archived,writes,reads}));
});
