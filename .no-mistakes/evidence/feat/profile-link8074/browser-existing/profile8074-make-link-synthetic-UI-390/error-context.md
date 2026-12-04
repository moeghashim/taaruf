# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: profile8074.spec.ts >> make link synthetic UI 390
- Location: e2e/profile8074.spec.ts:2:35

# Error details

```
Error: locator.check: Test ended.
Call log:
  - waiting for getByLabel('Bio', { exact: true })

```

# Test source

```ts
  1  | import crypto from "node:crypto";import {test,expect} from "@playwright/test";
  2  | for(const width of [390,1440])test("make link synthetic UI "+width,async({page},info)=>{
  3  |  await page.setViewportSize({width,height:1000});await page.context().addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetictaaruf-admin-salt").digest("hex"),url:"http://localhost:38074"}]);
  4  |  const writes:Record<string,unknown>[]=[];let revoked=false;let issued=false;
  5  |  await page.routeWebSocket("**/*",s=>s.close());await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!=="http://localhost:38074")return route.abort();if(!u.pathname.startsWith("/api/"))return route.continue();if(u.pathname!=="/api/admin/profile-links")return route.fulfill({json:{result:[]}});const a=route.request().postDataJSON();if(a.action==="search")return route.fulfill({json:{id:"synthetic",number:8074,name:"Synthetic Person",photosEligible:true}});if(a.action==="preview")return route.fulfill({json:{profile:{bio:"Enjoys reading"},photoCount:0}});if(a.action==="list")return route.fulfill({json:{page:issued?[{id:"grant",source:"v2",applicantName:"Synthetic Person",applicantNumber:8074,fields:["bio"],createdAt:1800000000000,createdBy:"authenticated_shared_admin",expiresAt:2000000000000,status:revoked?"revoked":"active",photos:"not included"}]:[],next:null}});writes.push(a);if(a.action==="issue"){issued=true;return route.fulfill({json:{url:"http://localhost:38074/profile-link/"+"a".repeat(64)}});}if(a.action==="revoke"){revoked=true;return route.fulfill({json:null});}return route.abort();});
> 6  |  await page.goto("/admin/profile-links");await page.getByLabel("Applicant number").fill("8074");await page.getByRole("button",{name:"Find applicant"}).click();await page.getByLabel("Bio",{exact:true}).check();await expect(page.getByRole("button",{name:"Generate link"})).toBeDisabled();await page.getByRole("button",{name:"Preview recipient view"}).click();await expect(page.getByRole("region",{name:"Recipient preview"})).toContainText("Enjoys reading");await page.getByLabel("Consent record").fill("Applicant authorized bio for one day, synthetic fixture.");await page.getByLabel("I have current applicant authorization").check();expect(writes).toEqual([]);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:info.outputPath("ready.png"),fullPage:true});await page.getByRole("button",{name:"Generate link"}).click();await expect(page.getByLabel("Generated link")).toHaveValue(/profile-link/);expect(writes[0]).toMatchObject({fields:["bio"],days:1,ownerConsentConfirmed:true,photoConsentConfirmed:false});await expect(page.getByRole("button",{name:"Copy link"})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);page.once("dialog",dialog=>dialog.accept());await page.getByRole("button",{name:"Revoke",exact:true}).click();await expect(page.getByText("revoked · Expires")).toBeVisible();await page.screenshot({path:info.outputPath("revoked.png"),fullPage:true});
     |                                                                                                                                                                                                          ^ Error: locator.check: Test ended.
  7  | });
  8  | for(const width of [390,1440])test("selected photo preview and applicant switch "+width,async({page})=>{
  9  |  await page.setViewportSize({width,height:1000});await page.context().addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetictaaruf-admin-salt").digest("hex"),url:"http://localhost:38074"}]);
  10 |  const writes:Record<string,unknown>[]=[];
  11 |  await page.routeWebSocket("**/*",s=>s.close());
  12 |  await page.route("**/*",async route=>{
  13 |   const u=new URL(route.request().url());if(u.origin!=="http://localhost:38074")return route.abort();if(!u.pathname.startsWith("/api/"))return route.continue();if(u.pathname!=="/api/admin/profile-links")return route.fulfill({json:{result:[]}});
  14 |   const a=route.request().postDataJSON();
  15 |   if(a.action==="list")return route.fulfill({json:{page:[],next:null}});
  16 |   if(a.action==="search")return route.fulfill({json:{id:String(a.number),number:a.number,name:"Synthetic "+a.number,photosEligible:a.number===8074}});
  17 |   if(a.action==="preview")return route.fulfill({json:{profile:a.fields.includes("bio")?{bio:"Synthetic text"}:{},photoCount:a.fields.includes("photos")?1:0}});
  18 |   if(a.action==="previewPhoto")return route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64")});
  19 |   writes.push(a);if(a.action==="issue")return route.fulfill({json:{url:"http://localhost:38074/profile-link/"+"e".repeat(64)}});return route.abort();
  20 |  });
  21 |  await page.goto("/admin/profile-links");await page.getByLabel("Applicant number").fill("8074");await page.getByRole("button",{name:"Find applicant"}).click();await page.getByLabel("Photos",{exact:true}).check();await page.getByRole("button",{name:"Preview recipient view"}).click();
  22 |  const photo=page.getByAltText("Recipient photo 1");await expect(photo).toBeVisible();await expect.poll(()=>photo.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(1);expect(writes).toEqual([]);
  23 |  await page.getByLabel("Applicant number").fill("8075");await page.getByRole("button",{name:"Find applicant"}).click();await expect(page.getByRole("heading",{name:"#8075 · Synthetic 8075"})).toBeVisible();await expect(page.getByLabel(/Photos —/)).not.toBeChecked();await expect(page.getByLabel(/Photos —/)).toBeDisabled();await expect(photo).toHaveCount(0);
  24 |  await page.getByLabel("Bio",{exact:true}).check();await page.getByRole("button",{name:"Preview recipient view"}).click();await page.getByLabel("Consent record").fill("Synthetic applicant approved one day of bio sharing.");await page.getByLabel("I have current applicant authorization").check();await page.getByRole("button",{name:"Generate link"}).click();await expect(page.getByLabel("Generated link")).toBeVisible();expect(writes).toEqual([expect.objectContaining({ownerRegistrationId:"8075",fields:["bio"],photoConsentConfirmed:false})]);
  25 | });
  26 | 
```