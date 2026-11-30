import { expect, test } from "@playwright/test";
const origin = "http://127.0.0.1:37165";
const limitError = "You have used all 3 withdrawals for this event. This interest has not been withdrawn and no submission slot has been returned.";
for (const width of [320, 390, 1280]) for (const gender of ["male", "female"]) for (const count of [0, 1, 2, 3]) {
  test(width + " " + gender + " withdrawals " + count, async ({ page }, info) => {
    await page.setViewportSize({width, height:900});
    let used = count;
    let withdrawn = false;
    const writes: unknown[] = [];
    const eligibility = () => ({canSubmitInterest:true,interestSubmissionLimit:3,interestSubmissionEventId:"event-a",interestSubmissions:withdrawn?[]:[{interestId:"interest-a",status:"in_progress"}],eventWithdrawalLimit:3,eventWithdrawalCount:used,eventWithdrawalsRemaining:3-used});
    const interest = () => ({interestId:"interest-a",direction:gender === "male"?"outbound":"private",femaleWorkflow:gender === "female",status:"in_progress",flowStatus:"in_progress",visibility:gender === "female"?"internal_only":"visible",canWithdraw:true,canRespond:false,canFinalApprove:false,ownFinalApproval:"pending",withdrawalLimit:3,withdrawalCount:used,withdrawalsRemaining:3-used,contactSharedAt:null,counterparty:{label:"Synthetic Applicant #42",gender:gender === "male"?"female":"male",age:30,imageUrls:[],fullProfileVisible:true}});
    await page.routeWebSocket("**/*", socket => socket.close());
    await page.route("**/*", route => {
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin)return route.abort();
      if(!url.pathname.startsWith("/api/"))return route.continue();
      if(request.method()!=="GET"){
        writes.push(request.postDataJSON());
        if(url.pathname!=="/api/applicant/interests")return route.fulfill({status:403,json:{}});
        // Count 2 simulates a concurrent withdrawal consuming the final allowance.
        if(count===2){used=3;return route.fulfill({status:409,json:{error:limitError}});}
        used++;withdrawn=true;return route.fulfill({json:{success:true}});
      }
      if(url.pathname.endsWith("/me"))return route.fulfill({json:{applicant:{name:"Synthetic Applicant",gender,status:"approved",profileCompletionStatus:"completed"},inbound:[],outbound:gender==="male"&&!withdrawn?[interest()]:[],privateDocumented:gender==="female"&&!withdrawn?[interest()]:[],...eligibility()}});
      if(url.pathname.endsWith("/interest-eligibility"))return route.fulfill({json:eligibility()});
      if(url.pathname.endsWith("/profile"))return route.fulfill({json:{registration:{name:"Synthetic Applicant",gender,imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}});
      if(url.pathname.endsWith("/events"))return route.fulfill({json:{upcoming:[],history:[]}});
      if(url.pathname.endsWith("/female-review"))return route.fulfill({json:{page:[],isDone:true,continueCursor:""}});
      if(url.pathname.endsWith("/matchmaker"))return route.fulfill({json:{matches:[],optedIn:false}});
      return route.fulfill({status:404,json:{error:"Unmocked API blocked"}});
    });
    await page.goto("/me?connection=interest-a#applicant-interests");
    const budget=page.getByTestId("event-withdrawal-budget");
    await expect(budget).toContainText(count+" of 3 used · "+(3-count)+" remaining");
    const button=page.getByRole("button",{name:"Withdraw",exact:true});
    await expect(button).toBeVisible();
    await expect(page.locator("#withdrawal-interest-a")).toContainText(count+" of 3 used");
    expect(await budget.evaluate(el=>getComputedStyle(el).fontFamily)).toBe(await page.locator(".portal-next").first().evaluate(el=>getComputedStyle(el).fontFamily));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await button.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("withdrawal.png"),fullPage:true});
    if(count===3){await expect(button).toBeDisabled();await expect(page.locator("#withdrawal-interest-a")).toContainText("reached the withdrawal limit");expect(writes).toEqual([]);return;}
    await expect(button).toBeEnabled();
    page.once("dialog",dialog=>{expect(dialog.message()).toContain("uses 1 of your 3 withdrawals");expect(dialog.message()).toContain("returns any interest slot charged");void dialog.dismiss();});
    await button.click();expect(writes).toEqual([]);
    page.once("dialog",dialog=>void dialog.accept());await button.click();
    await expect(budget).toContainText((count===2?3:count+1)+" of 3 used");
    expect(writes).toEqual([{action:"withdraw",interestId:"interest-a"}]);
    if(count===2){await expect(page.getByText(limitError,{exact:true})).toBeVisible();await expect(button).toBeDisabled();await page.screenshot({path:info.outputPath("limit-error.png"),fullPage:true});}
    else {await expect(button).toHaveCount(0);await expect(page.getByRole("button",{name:"Submit interest",exact:true})).toHaveCount(3);}
  });
}
