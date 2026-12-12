import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
for (const width of [390, 1280]) test("information flag set clear reload and pending regressions " + width, async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  const base=process.env.PENDING_INFORMATION_BASE_URL ?? "http://127.0.0.1:3688";
  await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic6887synthetic6887").digest("hex"),url:base}]);
  const ids=new Set<string>(["synthetic-1"]); let fail=false;
  const writes: string[]=[];
  const flagWrites: unknown[]=[];
  const rows=Array.from({length:28},(_,i)=>({_id:"synthetic-"+i,_creationTime:1700000000000+i,publicApplicantNumber:9000+i,name:"Fixture Member "+i,email:"fixture"+i+"@example.invalid",gender:"female",age:30,status:"pending",profileCompletionStatus:"completed"}));
  await page.route("**/api/**", async route=>{
    const req=route.request(); const path=new URL(req.url()).pathname;
    if(path==="/api/admin/pending-information") {
      if(req.method()==="POST") {
        flagWrites.push(req.postDataJSON());
        if(fail) return route.fulfill({status:400,json:{error:"Synthetic failure"}});
        const body=req.postDataJSON();
        if(body.pendingMoreInformation) ids.add(body.id);
        else ids.delete(body.id);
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
  await expect(page.locator("tbody tr").filter({hasText:"fixture1@example.invalid"}).locator("td").nth(5).getByText("Pending more information",{exact:true})).toBeVisible();
  await expect(page.getByRole("switch",{name:"Pending more information",exact:true})).toHaveCount(0);
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(row.locator("td").nth(1).getByText("Pending more information",{exact:true})).toHaveCount(0);
  await row.getByText("fixture0@example.invalid",{exact:true}).click();
  const detail=page.locator(".detail-pane.open");
  const toggle=detail.getByRole("switch",{name:"Pending more information",exact:true});
  await expect(toggle).toHaveAttribute("aria-checked","false");
  await toggle.focus(); await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked","true");
  await page.waitForTimeout(350);
  await page.screenshot({path:testInfo.outputPath("6928-profile-on-"+width+".png")});
  await page.getByRole("button",{name:"Close detail pane"}).click();
  await page.waitForTimeout(350);
  const status=row.locator("td").nth(5);
  await expect(status.getByText("Pending more information",{exact:true})).toBeVisible();
  const pending=await status.getByText("Pending",{exact:true}).boundingBox();
  const flag=await status.getByText("Pending more information",{exact:true}).boundingBox();
  expect(flag!.x).toBeGreaterThan(pending!.x); expect(Math.abs(flag!.y-pending!.y)).toBeLessThan(3);
  await expect(page.getByText("28 shown",{exact:true})).toBeVisible();
  await status.getByText("Pending more information",{exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath("6928-list-on-"+width+".png")});
  await page.reload();
  await expect(status.getByText("Pending more information",{exact:true})).toBeVisible();
  await row.getByText("fixture0@example.invalid",{exact:true}).click();
  await expect(toggle).toHaveAttribute("aria-checked","true");
  fail=true;
  await toggle.click();
  await expect(detail.getByRole("alert")).toContainText("Unable to save flag");
  await expect(toggle).toHaveAttribute("aria-checked","true");
  await page.screenshot({path:testInfo.outputPath("6928-save-error-"+width+".png")});
  fail=false;
  await toggle.focus(); await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-checked","false");
  await expect(status.getByText("Pending more information",{exact:true})).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath("6928-profile-off-"+width+".png")});
  await page.reload();
  await expect(status.getByText("Pending more information",{exact:true})).toHaveCount(0);
  ids.add("synthetic-0"); await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await expect(row.getByText("Pending more information",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Next",exact:true}).click();
  await expect(page.getByText("Page 2 of 2",{exact:true})).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(page.locator("tbody tr").getByText("Pending",{exact:true})).toHaveCount(3);
  await page.getByRole("button",{name:"Previous",exact:true}).click();
  const search=page.getByPlaceholder("Search by name, email, or phone…");
  await search.fill("fixture0@example.invalid");
  await page.getByRole("button",{name:"Sisters",exact:true}).click();
  await page.getByRole("button",{name:"Completed",exact:true}).click();
  await expect(page.getByText("1 shown",{exact:true})).toBeVisible();
  await expect(row.locator("td").nth(5).getByText("Pending more information",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Brothers",exact:true}).click();
  await expect(page.getByText("No matches.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"All members",exact:true}).click();
  await search.fill("");
  await expect(page.getByText("28 shown",{exact:true})).toBeVisible();
  await expect(page.getByText("Page 1 of 2",{exact:true})).toBeVisible();
  await expect(row.locator("td").nth(5).getByText("Pending",{exact:true})).toBeVisible();
  expect(writes).toEqual([]);
  expect(flagWrites).toEqual([
    {id:"synthetic-0",pendingMoreInformation:true},
    {id:"synthetic-0",pendingMoreInformation:false},
    {id:"synthetic-0",pendingMoreInformation:false},
  ]);
  await testInfo.attach("synthetic-browser-observations",{body:JSON.stringify({width,pendingShown:28,page:"Page 1 of 2",filteredShown:1,emptyMaleFilter:true,savedIds:[...ids],flagWrites,unexpectedWrites:writes},null,2),contentType:"application/json"});
});
