import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
for (const width of [390, 1280]) test("information flag set clear reload and pending regressions " + width, async ({ page, context }) => {
  await page.setViewportSize({ width, height: 900 });
  const base="http://127.0.0.1:3688";
  await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic6887synthetic6887").digest("hex"),url:base}]);
  const ids=new Set<string>(); let fail=false;
  const writes: string[]=[];
  const rows=Array.from({length:28},(_,i)=>({_id:"synthetic-"+i,_creationTime:1700000000000+i,publicApplicantNumber:9000+i,name:"Fixture Member "+i,email:"fixture"+i+"@example.invalid",gender:"female",age:30,status:"pending",profileCompletionStatus:"completed"}));
  await page.route("**/api/**", async route=>{
    const req=route.request(); const path=new URL(req.url()).pathname;
    if(path==="/api/admin/pending-information") {
      if(req.method()==="POST") {
        if(fail) return route.fulfill({status:400,json:{error:"Synthetic failure"}});
        const body=req.postDataJSON(); body.pendingMoreInformation?ids.add(body.id):ids.delete(body.id);
      }
      return route.fulfill({json:{ids:[...ids]}});
    }
    if(path==="/api/admin/non-responsive") return route.fulfill({json:{ids:[]}});
    if(path==="/api/admin/bridge") {
      const body=req.postDataJSON(); if(body.kind!=="query") writes.push(body.name);
      const result=body.name==="registrations.getAll"?rows:body.name==="interests.getByRegistration"?{inbound:[],outbound:[]}:(body.name.includes("Page") || body.name.startsWith("events.profileFilter"))?{page:[],isDone:true,continueCursor:""}:body.name.includes("settings")||body.name==="profileRejectionNotice.status"?null:[];
      return route.fulfill({json:{result}});
    }
    if(req.method()!=="GET") writes.push(path);
    return route.fulfill({json:{}});
  });
  await page.goto(base+"/admin/pending");
  const row=page.locator("tbody tr").filter({hasText:"fixture0@example.invalid"});
  await expect(page.getByText("28 shown",{exact:true})).toBeVisible();
  await row.getByRole("button",{name:"Flag: Pending more information",exact:true}).click();
  await expect(row.getByText("Pending more information",{exact:true})).toBeVisible();
  await expect(page.locator(".detail-pane.open")).toHaveCount(0);
  await expect(page.getByText("28 shown",{exact:true})).toBeVisible();
  await page.reload();
  await expect(row.getByText("Pending more information",{exact:true})).toBeVisible();
  await page.screenshot({path:"/Users/moeghashim/taaruf/privateops/pending6887-list-"+width+".png",fullPage:false});
  await row.getByText("fixture0@example.invalid",{exact:true}).click();
  const detail=page.locator(".detail-pane.open");
  await expect(detail.getByText("Pending more information",{exact:true})).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({path:"/Users/moeghashim/taaruf/privateops/pending6887-detail-"+width+".png",fullPage:false});
  fail=true;
  await detail.getByRole("button",{name:"Clear information flag",exact:true}).click();
  await expect(detail.getByRole("alert")).toContainText("Unable to save flag");
  await expect(detail.getByText("Pending more information",{exact:true})).toBeVisible();
  fail=false;
  await detail.getByRole("button",{name:"Clear information flag",exact:true}).click();
  await expect(row.getByText("Pending more information",{exact:true})).toHaveCount(0);
  await page.reload();
  await expect(row.getByRole("button",{name:"Flag: Pending more information",exact:true})).toBeEnabled();
  ids.add("synthetic-0"); await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await expect(row.getByText("Pending more information",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Next",exact:true}).click();
  await expect(page.getByText("Page 2 of 2",{exact:true})).toBeVisible();
  expect(writes).toEqual([]);
});
