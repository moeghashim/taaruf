import {expect,test,type Page} from "@playwright/test";
// WCAG's 4.5:1 normal-text contrast threshold independently checks that the
// required privacy assurance is readable on the rendered dialog surface.
async function expectReadablePrivacyCopy(page:Page){
 const contrast=await page.getByRole("dialog").locator("p").first().evaluate(element=>{
  const luminance=(color:string)=>{const channels=color.match(/[\d.]+/g)!.slice(0,3).map(Number).map(value=>{const c=value/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;});return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;};
  const foreground=luminance(getComputedStyle(element).color),background=luminance(getComputedStyle(element.closest('[role="dialog"]')!).backgroundColor);
  return (Math.max(foreground,background)+0.05)/(Math.min(foreground,background)+0.05);
 });
 expect(contrast).toBeGreaterThanOrEqual(4.5);
}
const origin="http://127.0.0.1:3754";
test.use({baseURL:origin,serviceWorkers:"block",channel:"chrome"});
async function mock(page:Page,gender:string,stage:string){
 const state={writes:[] as Record<string,unknown>[],saved:false,fail:false};
 const row=()=>({interestId:"one",direction:"inbound",status:"active",flowStatus:stage==="initial"||stage==="withdraw"?"awaiting_inbound_response":stage==="final"?"bio_review":"contact_shared",visibility:"admin_actionable",canRespond:stage==="initial",canFinalApprove:stage==="final",canPause:stage==="pause",canWithdraw:stage==="withdraw",paused:false,ownFinalApproval:"pending",contactSharedAt:stage==="close"||stage==="pause"?1:null,counterparty:{label:"Synthetic counterpart",gender:gender==="male"?"female":"male",age:30,imageUrls:[],fullProfileVisible:true,shareableBio:"Synthetic bio"}});
 await page.routeWebSocket("**/*",s=>s.close());
 await page.route("**/*",async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();if(!u.pathname.startsWith("/api/"))return route.continue();
 if(req.method()!=="GET"){if(u.pathname!=="/api/applicant/interests")return route.abort();state.writes.push(req.postDataJSON());if(state.fail)return route.fulfill({status:500,json:{error:"Synthetic failure. Retry."}});state.saved=true;return route.fulfill({json:{success:true,message:"Decision saved."}});}
 if(u.pathname.endsWith("/me"))return route.fulfill({json:{applicant:{name:"Synthetic Applicant",gender,status:"approved",profileCompletionStatus:"completed"},inbound:state.saved||stage==="withdraw"?[]:[row()],outbound:state.saved||stage!=="withdraw"?[]:[{...row(),direction:"outbound"}],privateDocumented:[],canSubmitInterest:false,interestSubmissionLimit:3,interestSubmissions:[]}});
 return route.fulfill({json:u.pathname.endsWith("/profile")?{registration:{name:"Synthetic Applicant",gender,imageUrls:[],imageStorageIds:[],interestSubmissionNumbers:[]}}:u.pathname.endsWith("/events")?{upcoming:[],history:[],eligibleInterestEvents:[]}:u.pathname.endsWith("/matchmaker")?{matches:[],optedIn:true}:u.pathname.endsWith("/female-review")?{page:[],isDone:true,continueCursor:""}:{canSubmitInterest:false}});
 });return state;
}
for(const gender of ["male","female"])for(const width of [390,1440])for(const stage of ["initial","final","pause","close"])test(gender+" "+width+" "+stage+" required private prompt",async({page},info)=>{
 await page.setViewportSize({width,height:1000});const state=await mock(page,gender,stage);page.on("dialog",d=>d.accept());await page.goto("/me?connection=one#applicant-interests");
 const label={initial:"Decline",final:"Decline After Bio",pause:"Pause",close:"Close Connection"}[stage]!;
 await page.getByRole("button",{name:label,exact:true}).click();
 const dialog=page.getByRole("dialog");await expect(dialog).toBeVisible();await expectReadablePrivacyCopy(page);await expect(dialog).toContainText("Your answer is visible only to our admins, never to the other participant.");await expect(dialog).toContainText("It helps us suggest more suitable profiles in the future.");
 expect(state.writes).toHaveLength(0);await dialog.getByRole("button",{name:"Cancel",exact:true}).click();expect(state.writes).toHaveLength(0);
 await page.getByRole("button",{name:label,exact:true}).click();await expect(dialog.getByRole("button",{name:"Continue with reason",exact:true})).toBeDisabled();await dialog.getByLabel("Reason (required)").fill("   ");await expect(dialog.getByRole("button",{name:"Continue with reason",exact:true})).toBeDisabled();expect(state.writes).toHaveLength(0);await dialog.getByLabel("Reason (required)").fill("  Private synthetic reason  ");
 await page.screenshot({path:info.outputPath("prompt.png"),fullPage:true});
 await dialog.getByRole("button",{name:"Continue with reason",exact:true}).click();await expect.poll(()=>state.writes.length).toBe(1);
 expect(state.writes[0].decisionNote).toBe("Private synthetic reason");expect(state.writes[0].decisionRequestId).toMatch(/^[a-z0-9-]+$/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test("failure retry retains request identity and no false success",async({page})=>{
 const state=await mock(page,"female","initial");state.fail=true;await page.goto("/me?connection=one#applicant-interests");
 for(const attempt of [1,2]){await page.getByRole("button",{name:"Decline",exact:true}).click();await page.getByLabel("Reason (required)").fill("retry reason");await page.getByRole("button",{name:"Continue with reason",exact:true}).click();await expect.poll(()=>state.writes.length).toBe(attempt);await expect(page.getByText("Synthetic failure. Retry.",{exact:true})).toBeVisible();}
 expect(state.writes[0].decisionRequestId).toBe(state.writes[1].decisionRequestId);await expect(page.getByText("Decision saved.",{exact:true})).toHaveCount(0);
});

for(const gender of ["male","female"])for(const width of [390,1440])test(`regular withdrawal has no private prompt: ${gender} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000});const state=await mock(page,gender,"withdraw");
 page.on("dialog",dialog=>dialog.accept());await page.goto("/me?connection=one#applicant-interests");
 await page.getByRole("button",{name:"Withdraw",exact:true}).click();
 await expect.poll(()=>state.writes.length).toBe(1);await expect(page.getByRole("dialog")).toHaveCount(0);
 expect(state.writes[0].action).toBe("withdraw");expect(state.writes[0]).not.toHaveProperty("decisionNote");expect(state.writes[0]).not.toHaveProperty("decisionRequestId");
});

async function harness(page:Page,role="brother",stage:string|undefined="initial",stale=false){
 const posts:Record<string,unknown>[]=[];let current=stage === "missing" ? undefined : stage;let done=false;let closed=false;
 await page.routeWebSocket("**/*",socket=>socket.close());
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin)return route.abort();
  if(!url.pathname.startsWith("/api/"))return route.continue();
  if(url.pathname!=="/api/applicant/female-review")return route.fulfill({status:403,json:{error:"Synthetic only"}});
  if(req.method()==="POST"){
   const body=req.postDataJSON();posts.push(body);await new Promise(resolve=>setTimeout(resolve,200));
   if(stale){done=true;return route.fulfill({status:409,json:{error:"This review is unavailable or has changed. Return to your portal and refresh."}});}
   if(body.action==="respond"&&body.decision==="accept")current="final";
   else {done=true;closed=body.approved===false||body.confirmed===false||body.decision==="decline";}
   return route.fulfill({json:{success:true}});
  }
  const row={interestId:"synthetic",role,state:closed?"closed":"in_review",ownAction:done?null:"review",ownActionStage:done?null:current,ownDecision:done?(closed?"declined":"approved"):"pending",canView:true};
  return route.fulfill({json:url.searchParams.has("interestId")?{...row,profile:{label:"Synthetic profile",age:30,imageUrls:[],...(current==="final"?{shareableBio:"Synthetic authorized bio"}:{})}}:{page:[row],isDone:true,continueCursor:""}});
 });return posts;
}

for(const width of [390,1440])for(const scenario of ["brother-initial","brother-final","sister-final"])test("token review required note "+scenario+" "+width,async({page},info)=>{
 await page.setViewportSize({width,height:950});const role=scenario.split("-")[0],stage=scenario.split("-")[1],posts=await harness(page,role,stage),token="a".repeat(64);
 await page.goto("/dashboard?femaleReview=synthetic&reviewToken="+token);await page.getByRole("button",{name:"Decline",exact:true}).click();
 await expect(page.getByRole("dialog")).toContainText("never to the other participant");await expect(page.getByRole("button",{name:"Continue with reason",exact:true})).toBeDisabled();await page.getByLabel("Reason (required)").fill("   ");await expect(page.getByRole("button",{name:"Continue with reason",exact:true})).toBeDisabled();expect(posts).toHaveLength(0);await page.getByRole("button",{name:"Cancel",exact:true}).click();expect(posts).toHaveLength(0);await page.getByRole("button",{name:"Decline",exact:true}).click();await page.getByLabel("Reason (required)").fill("Token review private reason");await page.screenshot({path:info.outputPath("review-prompt.png"),fullPage:true});
 await page.getByRole("button",{name:"Continue with reason",exact:true}).click();await expect.poll(()=>posts.length).toBe(1);expect(posts[0].decisionNote).toBe("Token review private reason");expect(posts[0].action).toBe(scenario==="brother-initial"?"respond":role==="brother"?"brother_final":"confirm");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const gender of ["male","female"])for(const width of [390,1440])for(const released of [false,true])test("matchmaker note "+gender+" "+width+" released="+released,async({page},info)=>{
 await page.setViewportSize({width,height:1000});await mock(page,gender,"initial");const posts:Record<string,unknown>[]=[];
 await page.route("**/api/applicant/matchmaker",async route=>{if(route.request().method()==="POST"){posts.push(route.request().postDataJSON());return route.fulfill({json:{success:true}});}return route.fulfill({json:{optedIn:true,matches:[{_id:"synthetic-match",status:released?"contact_shared":"reviewing",presentedAt:1,contactShared:released,canWithdraw:!released,canApprove:true,myApproval:false,partner:{name:"Synthetic Match",age:30,images:[],email:released?"synthetic@example.invalid":undefined}}]}});});
 page.on("dialog",d=>d.accept());await page.goto("/me#matchmaker-matching");
 if(released)await page.getByLabel("Your follow-up status",{exact:true}).selectOption("not_proceeding");else await page.getByRole("button",{name:"Withdraw",exact:true}).click();
 if(released){
  await expect(page.getByRole("dialog")).toContainText("never to the other participant");await expect(page.getByRole("button",{name:"Continue with reason",exact:true})).toBeDisabled();await page.getByLabel("Reason (required)").fill("   ");await expect(page.getByRole("button",{name:"Continue with reason",exact:true})).toBeDisabled();expect(posts).toHaveLength(0);await page.getByRole("button",{name:"Cancel",exact:true}).click();expect(posts).toHaveLength(0);await page.getByLabel("Your follow-up status",{exact:true}).selectOption("not_proceeding");await page.getByLabel("Reason (required)").fill("Private matchmaker reason");await page.screenshot({path:info.outputPath("matchmaker-note.png"),fullPage:true});await page.getByRole("button",{name:"Continue with reason",exact:true}).click();
 }
 await expect.poll(()=>posts.length).toBe(1);expect(posts[0].action).toBe(released?"followup":"withdraw");
 if(released)expect(posts[0].decisionNote).toBe("Private matchmaker reason");else{await expect(page.getByRole("dialog")).toHaveCount(0);expect(posts[0]).not.toHaveProperty("decisionNote");expect(posts[0]).not.toHaveProperty("decisionRequestId");}
});

for(const width of [390,1440])test("admin selection private history escaped "+width,async({page,context},info)=>{
 const {createHash}=await import("node:crypto");await context.addCookies([{name:"admin_token",value:createHash("sha256").update("synthetic-adminsynthetic-salt").digest("hex"),url:origin}]);await page.setViewportSize({width,height:1000});await page.routeWebSocket("**/*",s=>s.close());
 const male={_id:"male",name:"Synthetic Brother",gender:"male",age:30,status:"approved"},female={...male,_id:"female",name:"Synthetic Sister",gender:"female"};let writes=0;
 await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();if(!u.pathname.startsWith("/api/"))return route.continue();if(u.pathname!=="/api/admin/bridge")return route.fulfill({json:{}});const {kind,name,args}=route.request().postDataJSON();if(kind!=="query"){writes++;return route.abort();}let result:unknown=[];
 if(name==="registrations.getAll")result=[male,female];
 if(name==="interests.getAll")result=[{_id:"interest",fromRegistrationId:"male",toRegistrationId:"female",fromRegistration:male,toRegistration:female,status:"declined",source:"admin_entered",visibility:"admin_actionable",workbenchReview:{label:"Declined",progressCategory:"declined"}}];
 if(name==="matches.workbenchPage")result={page:[{_id:"match",maleRegistrationId:"male",femaleRegistrationId:"female",maleRegistration:male,femaleRegistration:female,status:"closed",interestType:"admin_suggested",initiatedBy:"admin_recommendation"}],isDone:true,continueCursor:""};
 if(name==="events.profileFilterCatalog")result={page:[],isDone:true,continueCursor:""};
 if(name==="privateDecisionNotes.forSelection")result=[{id:"note",authorName:args.matchId?"Match author":"Interest author",action:"decline",stage:"final",createdAt:1,note:'<script>window.privateLeak=true</script> Private reason'}];
 return route.fulfill({json:{result}});});
 await page.goto("/admin/workbench");await page.getByLabel("Select interest",{exact:true}).selectOption("interest");await expect(page.getByRole("region",{name:"Private participant reasons"})).toContainText("Interest author");await expect(page.getByRole("region",{name:"Private participant reasons"})).toContainText("<script>window.privateLeak=true</script>");expect(await page.evaluate(()=>Object.hasOwn(window,"privateLeak"))).toBe(false);await page.screenshot({path:info.outputPath("admin-private-history.png"),fullPage:true});await page.getByLabel("Select match",{exact:true}).selectOption("match");await expect(page.getByRole("region",{name:"Matches",exact:true}).getByRole("region",{name:"Private participant reasons"})).toContainText("Match author");expect(writes).toBe(0);
});
