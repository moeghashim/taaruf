import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
for (const width of [390, 1280]) test("pending archive/count/pagination/history " + width, async ({ page, context }) => {
  await page.setViewportSize({ width, height: 900 });
  const base = process.env.PORTAL_BASE || "http://localhost:3686";
  const token = process.env.ADMIN_TEST_COOKIE || crypto.createHash("sha256").update("synthetic6860synthetic6860").digest("hex");
  await context.addCookies([{ name: "admin_token", value: token, url: base }]);
  let archived = false;
  const writes: string[] = [];
  const rows = () => Array.from({ length: 28 }, (_, i) => ({ _id: "synthetic-" + i, _creationTime: 1700000000000 + i, publicApplicantNumber: 9000+i, name: "Fixture Member " + i, email: "fixture"+i+"@example.invalid", gender: "female", age: 30, status: "pending", profileCompletionStatus: "completed", ...(i===0 ? {archivedAt:0} : i===1 ? {archivedAt:123} : i===2&&archived ? {archivedAt:456} : {}) }));
  await page.route("**/api/**", async route => {
    const req = route.request(); const url = new URL(req.url());
    let result: unknown = [];
    if (url.pathname === "/api/admin/non-responsive") { if(req.method()!=="GET") writes.push(url.pathname); return route.fulfill({json:{ids:[]}}); }
    if (url.pathname === "/api/admin/bridge") {
      const body = req.postDataJSON(); if(body.kind!=="query") writes.push(body.name);
      if(body.name==="registrations.getAll") result=rows();
      else if(body.name.includes("Page")) result={page:[],isDone:true,continueCursor:""};
      else if(body.name.includes("settings")) result=null;
      return route.fulfill({json:{result}});
    }
    if(req.method()!=="GET") writes.push(url.pathname);
    return route.fulfill({json:{}});
  });
  await page.goto(base+"/admin/pending");
  await expect(page.getByText("26 shown",{exact:true})).toBeVisible();
  await expect(page.getByText("Page 1 of 2",{exact:true})).toBeVisible();
  await expect(page.locator("tbody")).not.toContainText("Fixture Member 0");
  await expect(page.getByText("fixture1@example.invalid",{exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Next",exact:true}).click();
  await expect(page.getByText("Page 2 of 2",{exact:true})).toBeVisible();
  archived=true;
  await page.evaluate(()=>window.dispatchEvent(new Event("admin-data-refresh")));
  await expect(page.getByText("25 shown",{exact:true})).toBeVisible();
  await expect(page.getByText("Page 1 of 1",{exact:true})).toBeVisible();
  await expect(page.getByText("fixture2@example.invalid",{exact:true})).toHaveCount(0);
  archived=false;
  await page.evaluate(()=>window.dispatchEvent(new Event("admin-data-refresh")));
  await expect(page.getByText("26 shown",{exact:true})).toBeVisible();
  await page.goto(base+"/admin/profiles");
  await page.getByRole("button",{name:/^Archived/}).click();
  await expect(page.getByText("2 shown",{exact:true})).toBeVisible();
  await expect(page.getByText("fixture0@example.invalid",{exact:true})).toBeVisible();
  await page.goto(base+"/admin/dashboard");
  await expect(page.locator('a.stat').filter({hasText:"Pending review"})).toContainText("26");
  await page.screenshot({path:"/Users/moeghashim/taaruf/privateops/archived-pending6860-"+width+".png",fullPage:true});
  expect(writes).toEqual([]);
});
