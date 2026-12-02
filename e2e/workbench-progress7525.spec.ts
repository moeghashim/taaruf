import { test, expect } from "@playwright/test";
import crypto from "node:crypto";

// Every synthetic case intercepts HTTP and WebSockets before navigation.
test.beforeEach(async ({page,context})=>{
 await page.routeWebSocket("**/*",socket=>socket.close());
 await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic-workbenchsynthetic-salt").digest("hex"),url:"http://127.0.0.1:3752"}]);
});
for(const width of [1440,390]) test("unified blocked category, stages and scoped counts "+width,async({page},info)=>{
 await page.setViewportSize({width,height:1000});
 const male={_id:"male",name:"Synthetic Brother",gender:"male",age:30,publicApplicantNumber:1,status:"approved"};
 const female={...male,_id:"female",name:"Synthetic Sister",gender:"female",publicApplicantNumber:2};
 const interests=["queued","active","queued","active","closed","declined","converted_to_match"].map((status,n)=>({_id:"i"+n,eventId:n===1?"b":"a",fromRegistrationId:n%2?"female":"male",toRegistrationId:n%2?"male":"female",fromRegistration:n%2?female:male,toRegistration:n%2?male:female,status,source:"platform_submission",visibility:"admin_actionable",match:null,workbenchReview:{label:n<2?"Blocked — brother #1 has another active match; Waiting on both — Final approval":"Closed",stageLabel:n<2?"Waiting on both — Final approval":undefined,progressCategory:n<4?"active":status,blockedByActiveMatch:n<2}}));
 let writes=0;
 await page.route("**/*",async route=>{
 const url=new URL(route.request().url());if(url.origin!=="http://127.0.0.1:3752")return route.abort();
 if(!url.pathname.startsWith("/api/"))return route.continue();
 if(url.pathname!=="/api/admin/bridge")return route.fulfill({json:{}});
 const {name,kind}=route.request().postDataJSON();if(kind==="mutation"){writes++;return route.abort();}
 let result:unknown=[];
 if(name==="registrations.getAll")result=[male,female];
 if(name==="interests.getAll")result=interests;
 if(name==="events.profileFilterCatalog")result={page:["a","b"].map(_id=>({_id,title:"Event "+_id,startsAt:1})),isDone:true,continueCursor:""};
 if(name==="matches.workbenchPage")result={page:[],isDone:true,continueCursor:""};
 return route.fulfill({json:{result}});
 });
 await page.goto("/admin/workbench");
 const region=page.getByRole("region",{name:"Interests",exact:true}), filter=region.getByLabel("Interests status"),select=region.getByLabel("Select interest",{exact:true});
 await expect(select.locator("option")).toHaveCount(8);
 await expect(filter.locator('option[value="blocked_by_active_match"]')).toHaveText("Blocked by active match (2)");
 await expect(filter.locator('option[value="queued"]')).toHaveCount(0);
 await filter.selectOption("active");await expect(select.locator("option")).toHaveCount(3);await expect(select.locator('option[value="i2"]')).toHaveCount(1);await expect(select.locator('option[value="i3"]')).toHaveCount(1);
 await filter.selectOption("blocked_by_active_match");await expect(select.locator("option")).toHaveCount(3);
 await select.selectOption("i0");await expect(region.getByText("Review stage: Waiting on both — Final approval",{exact:true})).toBeVisible();
 await expect(region.getByRole("button",{name:"Close interest",exact:true})).toBeVisible();
 await page.screenshot({path:info.outputPath("blocked-"+width+".png"),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByLabel("Filter workbench by event").selectOption("a");await expect(filter.locator("option:checked")).toHaveText("Blocked by active match (1)");
 await page.getByLabel("Filter workbench by event").selectOption("matchmaker");await expect(filter.locator("option:checked")).toHaveText("Blocked by active match (0)");await expect(select.locator("option")).toHaveCount(1);
 await page.getByLabel("Filter workbench by event").selectOption("all");
 interests[0].workbenchReview.blockedByActiveMatch=false;
 await page.evaluate(()=>window.dispatchEvent(new Event("admin-data-refresh")));
 await expect(filter.locator("option:checked")).toHaveText("Blocked by active match (1)");
 await filter.selectOption("active");await expect(select.locator("option")).toHaveCount(4);
 expect(writes).toBe(0);
});
