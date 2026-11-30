import { test, expect } from '@playwright/test';
const origin='http://127.0.0.1:3715';
test.use({baseURL:origin,serviceWorkers:'block'});
for(const gender of ['male','female']) test('Eligible '+gender+' submits without reading Information using synthetic APIs',async({page},testInfo)=>{
 const writes: {path:string,body:any}[]=[];
 await page.setViewportSize({width:390,height:900});
    await page.routeWebSocket("**/*", socket => socket.close());
    await page.route("**/*", route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (request.method() !== "GET") {
        const body = request.postDataJSON();
        writes.push({path:url.pathname,body});
        if(url.pathname === "/api/applicant/interests" && body.action === "lookup_name") return route.fulfill({json:{firstName:"Test Partner"}});
        if(url.pathname === "/api/applicant/interests" && body.action === "submit_number") return route.fulfill({json:{message:"Synthetic interest received"}});
        return route.fulfill({status:403,json:{}});
      }
      const eligibility = {canSubmitInterest:true,interestSubmissionEventId:"synthetic-event",interestSubmissionLimit:3,interestSubmissions:[]};
      if (url.pathname === "/api/applicant/me") return route.fulfill({json:{applicant:{name:"Synthetic Applicant",gender,status:"approved",applicantNumber:999,profileCompletionStatus:"completed"},inbound:[],outbound:[],privateDocumented:[],...eligibility}});
      if (url.pathname === "/api/applicant/profile") return route.fulfill({json:{registration:{name:"Synthetic Applicant",gender,email:"synthetic@example.invalid",dateOfBirth:"1996-05-14",education:"bachelor",ethnicity:"Synthetic",imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}});
      if (url.pathname === "/api/applicant/events") return route.fulfill({json:{upcoming:[],history:[],eligibleInterestEvents:[]}});
      if (url.pathname === "/api/applicant/interest-eligibility") return route.fulfill({json:eligibility});
      if (url.pathname === "/api/applicant/female-review") return route.fulfill({json:{page:[],isDone:true,continueCursor:""}});
      if (url.pathname === "/api/applicant/matchmaker") return route.fulfill({json:{optedIn:false,matches:[]}});
      return route.fulfill({status:404,json:{error:"Unmocked API blocked"}});
    });

 await page.goto('/me#applicant-interests');
 const form=page.getByRole('form',{name:'Interest 1',exact:true});
 await expect(form).toBeVisible();
 await expect(page.getByRole('dialog')).toHaveCount(0);
 const reminder=page.locator('#applicant-interests .portal-next');
 const metrics=await reminder.evaluate(el=>{const s=getComputedStyle(el);const other=getComputedStyle(document.querySelector('#overview .portal-next') || document.querySelector('.portal-next'));return {font:s.fontFamily,size:s.fontSize,margin:s.marginBlock,otherFont:other.fontFamily,otherSize:other.fontSize,otherMargin:other.marginBlock}});
 expect(metrics.font).toBe(metrics.otherFont);expect(metrics.size).toBe(metrics.otherSize);expect(metrics.margin).toBe(metrics.otherMargin);
 await form.getByLabel('Applicant #',{exact:false}).fill('123');
 await form.getByLabel('First name').click();
 await expect(form.getByLabel('First name')).toHaveValue('Test Partner');
 await form.getByRole('button',{name:'Submit interest',exact:true}).click();
 await expect(page.getByText(gender==='female'?'Your interest has been submitted for admin review. An admin will review it before sharing it with the brother.':'Synthetic interest received',{exact:true})).toBeVisible();
 expect(writes.map(w=>w.body.action)).toEqual(['lookup_name','submit_number']);
 expect(writes[1]).toEqual({path:'/api/applicant/interests',body:{action:'submit_number',expectedEventId:'synthetic-event',applicantNumber:123}});
 await expect(page).toHaveURL(/#applicant-interests$/);
 await page.screenshot({path:testInfo.outputPath('unread-submit.png'),fullPage:true});
 await testInfo.attach('synthetic-submission.json',{body:JSON.stringify({gender,writes,metrics},null,2),contentType:'application/json'});
});
