import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
const origin="http://127.0.0.1:38014";
async function fixture(page:Page){
 const state={account:"synthetic-a", events:[{_id:"event-a",title:"Community gathering",location:"Synthetic venue",startsAt:2000000000000},{_id:"event-b",title:"Selected gathering",location:"Synthetic private venue",startsAt:2000100000000}],writes:[] as unknown[]};
 await page.routeWebSocket("**/*",socket=>socket.close());
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin!==origin)return route.abort();if(!url.pathname.startsWith("/api/"))return route.continue();
  if(req.method()!=="GET"){
   if(url.pathname!=="/api/applicant/events")return route.abort();const body=req.postDataJSON();state.writes.push(body);state.events=state.events.filter(e=>e._id!==body.eventId);return route.fulfill({json:{result:{registrationStatus:"pending"}}});
  }
  const eligibility={canSubmitInterest:false,interestSubmissionEventId:null,interestSubmissionLimit:3,interestSubmissions:[]};
  if(url.pathname.endsWith("/me"))return route.fulfill({json:{...eligibility,applicant:{applicantNumber:8014,name:"Synthetic Applicant",gender:"male",status:"approved",profileCompletionStatus:"completed"},inbound:[],outbound:[],privateDocumented:[]}});
  if(url.pathname.endsWith("/events"))return route.fulfill({json:{bannerApplicantId:state.account,bannerCandidates:state.events,upcoming:state.events.map(e=>({...e,endsAt:e.startsAt+3600000,status:"scheduled",registration:null})),history:[]}});
  return route.fulfill({json:url.pathname.endsWith("/profile")?{registration:{name:"Synthetic Applicant",gender:"male",imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}:url.pathname.endsWith("/female-review")?{page:[],isDone:true,continueCursor:""}:url.pathname.endsWith("/matchmaker")?{matches:[],optedIn:true}:eligibility});
 });return state;
}
for(const width of [390,1440])test("top banner keyboard dismissal, account/event scope and registration "+width,async({page},info)=>{
 await page.setViewportSize({width,height:1000});const state=await fixture(page);await page.goto("/me");const banner=page.getByRole("region",{name:"Available events"});await expect(banner).toBeVisible();
 expect((await banner.boundingBox())!.y).toBeLessThan((await page.locator("h1").boundingBox())!.y);
 await expect(banner).toContainText("2 events are open");await expect(page.getByRole("dialog")).toHaveCount(0);
 const dismiss=banner.getByRole("button",{name:"Dismiss notice for Community gathering"});await dismiss.focus();await page.keyboard.press("Enter");await expect(banner).not.toContainText("Community gathering");await page.reload();await expect(banner).not.toContainText("Community gathering");
 state.events.push({_id:"event-c",title:"New gathering",location:"Synthetic venue",startsAt:2000200000000});await page.reload();await expect(banner).toContainText("New gathering");
 state.account="synthetic-b";await page.reload();await expect(banner).toContainText("Community gathering");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath("banner.png"),fullPage:true});
 const register=banner.getByRole("button",{name:"Register",exact:true}).first();await register.focus();await page.keyboard.press("Enter");await expect(banner).not.toContainText("Community gathering");expect(state.writes).toEqual([{action:"register",eventId:"event-a"}]);
 await banner.getByRole("link",{name:"View event"}).first().click();await expect(page).toHaveURL(/#events$/);await expect(page.getByRole("dialog")).toHaveCount(0);
});

for(const width of [390,1440])test("access-only pending review undo cancel confirm and concurrency "+width,async({page},info)=>{
 await page.setViewportSize({width,height:1000});
 await page.context().addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetictaaruf-admin-salt").digest("hex"),url:origin}]);
 const event={_id:"event-a",title:"Selected gathering",eventCode:"synthetic",eventMonth:"2033-05",location:"Synthetic venue",startsAt:2000000000000,endsAt:2000003600000,status:"scheduled",visibility:"selected",selectedApplicantIds:["person-a"],maleCapacity:60,femaleCapacity:60,registrations:[],waitlistEntries:[],counts:{malePending:0,maleApproved:0,femalePending:0,femaleApproved:0,maleWaitlisted:0,femaleWaitlisted:0},canDelete:false};
 const people=[{_id:"person-a",name:"Existing Applicant",publicApplicantNumber:1},{_id:"person-b",name:"New Applicant",publicApplicantNumber:2},{_id:"person-c",name:"Concurrent Applicant",publicApplicantNumber:3}];const writes:unknown[]=[];const mail:string[]=[];
 await page.routeWebSocket("**/*",s=>s.close());await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin!==origin)return route.abort();if(!url.pathname.startsWith("/api/"))return route.continue();
  if(/email|invitation/.test(url.pathname)){mail.push(url.pathname);return route.abort();}
  if(url.pathname==="/api/admin/bridge"){
   const body=req.postDataJSON();return route.fulfill({json:{result:body.name==="events.getAll"?[event]:body.name==="events.getDetail"?event:body.name==="registrations.getAll"?people:[]}});
  }
  if(url.pathname==="/api/admin/event-registration"){
   const body=req.postDataJSON();writes.push(body);event.selectedApplicantIds=body.selectedApplicantIds;return route.fulfill({json:{success:true,result:event}});
  }
  return route.fulfill({json:{}});
 });
 await page.goto("/admin/events");await page.getByRole("button",{name:/Selected gathering/}).click();
 const editor=page.locator("form").filter({has:page.getByRole("button",{name:/Confirm (audience changes|additions)/})});
 await editor.getByRole("button",{name:"Add #2 · New Applicant",exact:true}).focus();await page.keyboard.press("Enter");
 await expect(editor.getByRole("region",{name:"Pending audience review"})).toContainText("1 additions");expect(writes).toEqual([]);
 await editor.getByRole("button",{name:"Undo addition for #2 · New Applicant"}).click();await expect(editor.getByRole("region",{name:"Pending audience review"})).toHaveCount(0);
 await editor.getByRole("button",{name:"Add #2 · New Applicant",exact:true}).click();await editor.getByRole("button",{name:"Cancel pending changes"}).click();expect(writes).toEqual([]);
 await editor.getByRole("button",{name:"Add #2 · New Applicant",exact:true}).click();
 await page.screenshot({path:info.outputPath("pending-review.png"),fullPage:true});
 await editor.getByRole("button",{name:"Confirm additions",exact:true}).focus();await page.keyboard.press("Enter");await expect(editor).toContainText("no emails were sent or queued");expect(writes).toHaveLength(1);expect(writes[0]).toMatchObject({action:"confirmAudience",expectedSelectedApplicantIds:["person-a"],selectedApplicantIds:["person-a","person-b"]});expect(mail).toEqual([]);
 await editor.getByRole("button",{name:"Add #3 · Concurrent Applicant",exact:true}).click();event.selectedApplicantIds=["person-b"];await page.evaluate(()=>dispatchEvent(new Event("focus")));await expect(editor).toContainText("audience changed while you were reviewing");await expect(editor.getByRole("button",{name:"Confirm additions",exact:true})).toBeDisabled();await editor.getByRole("button",{name:"Cancel pending changes"}).click();expect(writes).toHaveLength(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
