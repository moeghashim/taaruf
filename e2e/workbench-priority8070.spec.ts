import { test, expect, type Locator } from "@playwright/test";
import crypto from "node:crypto";
async function keyboardSelect(select: Locator, steps: number, expected: string) {
  await select.focus();
  await expect(select).toBeFocused();
  await select.press("Space");
  for (let step = 0; step < steps; step++) await select.press("ArrowDown");
  await select.press("Enter");
  await expect(select).toHaveValue(expected);
  await select.press("Tab");
  await expect(select).not.toBeFocused();
  await expect(select).toHaveValue(expected);
}

for (const width of [1440, 390]) test("stable priority, filters, historical selection and input coverage " + width, async ({ page, context, browserName }, info) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({width,height:1000});
  await page.routeWebSocket("**/*", socket => socket.close());
  await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic-workbenchsynthetic-salt").digest("hex"),url:"http://127.0.0.1:3807"}]);
  const male = {_id:"male",name:"Synthetic Brother",gender:"male",age:30,publicApplicantNumber:1,status:"approved"};
  const female = {...male,_id:"female",name:"Synthetic Sister",gender:"female",publicApplicantNumber:2};
  const interests = ["closed","active","active","new","converted_to_match","deferred"].map((status,n)=>({_id:"i"+n,eventId:n===3?"b":"a",fromRegistrationId:"male",toRegistrationId:"female",fromRegistration:male,toRegistration:female,status,source:"platform_submission",visibility:"admin_actionable",match:null,matchId:"m"+n,mutual:n===3?null:{state:n===4?"completed":"open",submissions:[]},workbenchReview:{label:n===0?"Closed":n===4?"Contacts released":"Waiting on both — Final approval",progressCategory:n===4?"contacts_released":status,blockedByActiveMatch:n===2}}));
  // Unfinished linked rows coexist with completed history and blocked rows.
  const matches = ["closed","reviewing","declined","new","contact_shared","paused"].map((status,n)=>({_id:"m"+n,status,interestId:"i"+n,maleRegistrationId:"male",femaleRegistrationId:"female",maleRegistration:male,femaleRegistration:female,interest:interests[n]}));
  let writes=0;
  await page.route("**/*", async route => {
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:3807")return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    if(url.pathname!=="/api/admin/bridge")return route.fulfill({json:{}});
    const {name,kind}=route.request().postDataJSON();
    if(kind==="mutation"){writes++;return route.abort();}
    let result:unknown=[];
    if(name==="registrations.getAll")result=[male,female];
    if(name==="interests.getAll")result=interests;
    if(name==="events.profileFilterCatalog")result={page:["a","b"].map(_id=>({_id,title:"Event "+_id,startsAt:1})),isDone:true,continueCursor:""};
    if(name==="matches.workbenchPage")result={page:matches,isDone:true,continueCursor:""};
    return route.fulfill({json:{result}});
  });
  await page.goto("/admin/workbench");
  const interest=page.getByLabel("Select interest",{exact:true}), match=page.getByLabel("Select match",{exact:true});
  const values=async (select:typeof interest)=>select.locator("option").evaluateAll(options=>options.map(o=>(o as HTMLOptionElement).value));
  await expect(interest.locator("option")).toHaveCount(7);
  expect(await values(interest)).toEqual(["","i1","i3","i5","i0","i2","i4"]);
  expect(await values(match)).toEqual(["","m1","m3","m4","m5","m0","m2"]);
  await expect(page.getByText("6 interests · 6 matches. Global conflict and consent checks still apply.")).toBeVisible();
  if (browserName === "firefox") {
    await keyboardSelect(match, 1, "m1");
    await keyboardSelect(match, 4, "m0");
    await expect(page.getByRole("heading", {name: "Evaluating match · closed", exact: true})).toBeVisible();
    await keyboardSelect(interest, 1, "i1");
    await keyboardSelect(interest, 3, "i0");
    await expect(page.getByRole("heading", {name: /Evaluating interest · .*Closed/})).toBeVisible();
  } else {
    if (width === 390) {
      await match.tap();
      await page.keyboard.press("Escape");
      await expect(match).toBeFocused();
      await interest.tap();
      await page.keyboard.press("Escape");
      await expect(interest).toBeFocused();
    }
    await match.focus();await expect(match).toBeFocused();await page.keyboard.press("Tab");await expect(match).not.toBeFocused();
    await match.selectOption("m1");await expect(match).toHaveValue("m1");
    await match.selectOption("m0");await expect(match).toHaveValue("m0");
    await interest.selectOption("i0");await expect(interest).toHaveValue("i0");
  }
  await page.getByLabel("Matches status",{exact:true}).selectOption("closed");expect(await values(match)).toEqual(["","m0"]);await expect(match).toHaveValue("m0");
  await page.getByLabel("Matches status",{exact:true}).selectOption("all");
  await page.getByLabel("Interests status",{exact:true}).selectOption("blocked_by_active_match");expect(await values(interest)).toEqual(["","i2"]);
  await page.getByLabel("Interests status",{exact:true}).selectOption("all");
  await page.getByLabel("Filter workbench by event").selectOption("a");
  expect(await values(interest)).toEqual(["","i1","i5","i0","i2","i4"]);
  expect(await values(match)).toEqual(["","m1","m4","m5","m0","m2"]);
  await page.getByLabel("Mutual only",{exact:false}).check();
  expect(await values(interest)).toEqual(["","i1","i5","i0","i2","i4"]);
  await page.getByLabel("Interests status",{exact:true}).selectOption("contacts_released");expect(await values(interest)).toEqual(["","i4"]);
  if (browserName === "firefox") await keyboardSelect(interest, 1, "i4");
  else { await interest.selectOption("i4");await expect(interest).toHaveValue("i4"); }
  await page.getByLabel("Filter workbench by event").selectOption("b");await expect(interest.locator("option")).toHaveCount(1);await expect(match.locator("option")).toHaveCount(1);
  await page.getByLabel("Mutual only",{exact:false}).uncheck();await page.getByLabel("Interests status",{exact:true}).selectOption("all");expect(await values(interest)).toEqual(["","i3"]);expect(await values(match)).toEqual(["","m3"]);
  await page.getByLabel("Filter workbench by event").selectOption("all");
  await page.screenshot({path:info.outputPath("priority-"+width+".png"),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(writes).toBe(0);
  expect(errors).toEqual([]);
});
