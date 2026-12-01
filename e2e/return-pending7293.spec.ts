import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
for (const width of [390,1280]) test("synthetic return to pending and preserved approval " + width, async({page,context},info)=>{
 const base=process.env.PORTAL_BASE||"http://localhost:3729";
 await page.setViewportSize({width,height:900});await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic7293synthetic7293").digest("hex"),url:base}]);
 let status="rejected";const writes:string[]=[];
 const profile=()=>({_id:"synthetic-7293",_creationTime:1,name:"Synthetic Reversal Fixture",email:"synthetic7293@example.invalid",publicApplicantNumber:9999,age:30,gender:"male",status,createdAt:1,profileCompletionStatus:"completed"});
 await page.routeWebSocket("**/*",s=>s.close());
 await page.route("**/*",async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==base)return route.abort();if(!u.pathname.startsWith("/api/"))return route.continue();
 if(u.pathname==="/api/admin/revoke-approval"){writes.push(u.pathname);expect(req.postDataJSON()).toEqual({registrationId:"synthetic-7293"});status="pending";return route.fulfill({json:{success:true}});}
 if(u.pathname==="/api/admin/bridge"){const b=req.postDataJSON();if(b.kind!=="query"){writes.push(b.name);return route.abort();}let result:unknown=[];if(b.name==="registrations.getAll")result=[profile(),{...profile(),_id:"archived-fixture",email:"archived@example.invalid",status:"pending",archivedAt:0}];else if(b.name.includes("Page"))result={page:[],isDone:true,continueCursor:""};else if(b.name==="profileRejectionNotice.status")result={state:status==="rejected"?"pending":"cancelled",notBefore:Date.now()+900000,attempted:false};return route.fulfill({json:{result}});}
 return route.fulfill({json:{ids:[]}});});
 await page.goto(base+"/admin/profiles");await page.getByRole("row").filter({hasText:"synthetic7293@example.invalid"}).click();
 const back=page.getByRole("button",{name:"Return to pending",exact:true});await expect(back).toBeVisible();await expect(page.getByRole("button",{name:"Approve profile",exact:true})).toBeVisible();await expect(page.getByText(/emails already sent or in flight cannot be recalled/)).toBeVisible();
 await back.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath("synthetic-return-pending.png")});
 page.once("dialog",async d=>{expect(d.message()).toContain("without approving");await d.dismiss();});await back.click();expect(writes).toEqual([]);
 page.once("dialog",async d=>d.accept());await back.click();await expect(back).toHaveCount(0);await expect(page.getByRole("button",{name:"Reject profile",exact:true})).toBeVisible();expect(writes).toEqual(["/api/admin/revoke-approval"]);
 await page.goto(base+"/admin/pending");await expect(page.getByText("1 shown",{exact:true})).toBeVisible();await expect(page.getByText("archived@example.invalid",{exact:true})).toHaveCount(0);
});
