# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: workbench-priority8070.spec.ts >> keyboard review prioritized interest 1440
- Location: e2e/workbench-priority8070.spec.ts:124:10

# Error details

```
Error: expect(locator).toHaveValue(expected) failed

Locator:  getByLabel('Select interest', { exact: true })
Expected: "i1"
Received: ""
Timeout:  5000ms

Call log:
  - Expect "toHaveValue" with timeout 5000ms
  - waiting for getByLabel('Select interest', { exact: true })
    14 × locator resolved to <select aria-label="Select interest">…</select>
       - unexpected value ""

```

```yaml
- combobox "Select interest":
  - option "Select an interest" [selected]
  - 'option "#1 Synthetic Brother → #2 Synthetic Sister | Active | Final approval | Waiting on both"'
  - 'option "#1 Synthetic Brother → #2 Synthetic Sister | New | Final approval | Waiting on both"'
  - 'option "#1 Synthetic Brother → #2 Synthetic Sister | Deferred | Final approval | Waiting on both"'
  - 'option "#1 Synthetic Brother → #2 Synthetic Sister | Closed | Closed | No action"'
  - 'option "#1 Synthetic Brother → #2 Synthetic Sister | Blocked by active match | Review stage: Waiting on both — Final approval"'
  - 'option "#1 Synthetic Brother → #2 Synthetic Sister | Contacts released | Contacts released | No action"'
```

# Test source

```ts
  1   | import { test, expect, type Locator, type Page, type BrowserContext } from "@playwright/test";
  2   | import crypto from "node:crypto";
  3   | async function keyboardSelect(select: Locator, steps: number, expected: string) {
  4   |   await select.page().bringToFront();
  5   |   await select.focus();
  6   |   await expect(select).toBeFocused();
  7   |   const keyboard = select.page().keyboard;
  8   |   await keyboard.press("Space");
  9   |   for (let step = 0; step < steps; step++) await keyboard.press("ArrowDown");
  10  |   await keyboard.press("Enter");
> 11  |   await expect(select).toHaveValue(expected);
      |                        ^ Error: expect(locator).toHaveValue(expected) failed
  12  |   await keyboard.press("Tab");
  13  |   await expect(select).not.toBeFocused();
  14  |   await expect(select).toHaveValue(expected);
  15  | }
  16  | 
  17  | async function prepareWorkbench(page: Page, context: BrowserContext, width: number) {
  18  |   const errors: string[] = [];
  19  |   page.on("pageerror", error => errors.push(error.message));
  20  |   await page.setViewportSize({width,height:1000});
  21  |   await page.routeWebSocket("**/*", socket => socket.close());
  22  |   await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic-workbenchsynthetic-salt").digest("hex"),url:"http://127.0.0.1:3807"}]);
  23  |   const male = {_id:"male",name:"Synthetic Brother",gender:"male",age:30,publicApplicantNumber:1,status:"approved"};
  24  |   const female = {...male,_id:"female",name:"Synthetic Sister",gender:"female",publicApplicantNumber:2};
  25  |   const interests = ["closed","active","active","new","converted_to_match","deferred"].map((status,n)=>({_id:"i"+n,eventId:n===3?"b":"a",fromRegistrationId:"male",toRegistrationId:"female",fromRegistration:male,toRegistration:female,status,source:"platform_submission",visibility:"admin_actionable",match:null,matchId:"m"+n,mutual:n===3?null:{state:n===4?"completed":"open",submissions:[]},workbenchReview:{label:n===0?"Closed":n===4?"Contacts released":"Waiting on both — Final approval",progressCategory:n===4?"contacts_released":status,blockedByActiveMatch:n===2}}));
  26  |   // Unfinished linked rows coexist with completed history and blocked rows.
  27  |   const matches = ["closed","reviewing","declined","new","contact_shared","paused"].map((status,n)=>({_id:"m"+n,status,interestId:"i"+n,maleRegistrationId:"male",femaleRegistrationId:"female",maleRegistration:male,femaleRegistration:female,interest:interests[n]}));
  28  |   let writes=0;
  29  |   await page.route("**/*", async route => {
  30  |     const url=new URL(route.request().url());
  31  |     if(url.origin!=="http://127.0.0.1:3807")return route.abort();
  32  |     if(!url.pathname.startsWith("/api/"))return route.continue();
  33  |     if(url.pathname!=="/api/admin/bridge")return route.fulfill({json:{}});
  34  |     const {name,kind}=route.request().postDataJSON();
  35  |     if(kind==="mutation"){writes++;return route.abort();}
  36  |     let result:unknown=[];
  37  |     if(name==="registrations.getAll")result=[male,female];
  38  |     if(name==="interests.getAll")result=interests;
  39  |     if(name==="events.profileFilterCatalog")result={page:["a","b"].map(_id=>({_id,title:"Event "+_id,startsAt:1})),isDone:true,continueCursor:""};
  40  |     if(name==="matches.workbenchPage")result={page:matches,isDone:true,continueCursor:""};
  41  |     return route.fulfill({json:{result}});
  42  |   });
  43  |   await page.goto("/admin/workbench");
  44  |   return { errors, writes: () => writes };
  45  | }
  46  | 
  47  | for (const width of [1440, 390]) test("stable priority, filters, historical selection and input coverage " + width, async ({ page, context }, info) => {
  48  |   const evidence = await prepareWorkbench(page, context, width);
  49  |   const interest=page.getByLabel("Select interest",{exact:true}), match=page.getByLabel("Select match",{exact:true});
  50  |   const values=async (select:typeof interest)=>select.locator("option").evaluateAll(options=>options.map(o=>(o as HTMLOptionElement).value));
  51  |   await expect(interest.locator("option")).toHaveCount(7);
  52  |   expect(await values(interest)).toEqual(["","i1","i3","i5","i0","i2","i4"]);
  53  |   expect(await values(match)).toEqual(["","m1","m3","m4","m5","m0","m2"]);
  54  |   await expect(page.getByText("6 interests · 6 matches. Global conflict and consent checks still apply.")).toBeVisible();
  55  |   if (info.project.name.endsWith("native-keyboard")) {
  56  |     await keyboardSelect(match, 1, "m1");
  57  |     await expect(page.getByRole("heading", {name: "Evaluating match · reviewing", exact: true})).toBeVisible();
  58  |     await keyboardSelect(match, 4, "m0");
  59  |     await expect(page.getByRole("heading", {name: "Evaluating match · closed", exact: true})).toBeVisible();
  60  |     await keyboardSelect(interest, 1, "i1");
  61  |     await expect(page.getByRole("heading", {name: /Evaluating interest · .*Active/})).toBeVisible();
  62  |     await keyboardSelect(interest, 3, "i0");
  63  |     await expect(page.getByRole("heading", {name: /Evaluating interest · .*Closed/})).toBeVisible();
  64  |   } else {
  65  |     if (width === 390) {
  66  |       await match.tap();
  67  |       await page.keyboard.press("Escape");
  68  |       await expect(match).toBeFocused();
  69  |       await interest.tap();
  70  |       await page.keyboard.press("Escape");
  71  |       await expect(interest).toBeFocused();
  72  |     }
  73  |     await match.focus();await expect(match).toBeFocused();await page.keyboard.press("Tab");await expect(match).not.toBeFocused();
  74  |     await match.selectOption("m1");await expect(match).toHaveValue("m1");
  75  |     await expect(page.getByRole("heading", {name: "Evaluating match · reviewing", exact: true})).toBeVisible();
  76  |     await match.selectOption("m0");await expect(match).toHaveValue("m0");
  77  |     await expect(page.getByRole("heading", {name: "Evaluating match · closed", exact: true})).toBeVisible();
  78  |     await interest.selectOption("i1");await expect(interest).toHaveValue("i1");
  79  |     await expect(page.getByRole("heading", {name: /Evaluating interest · .*Active/})).toBeVisible();
  80  |     await interest.selectOption("i0");await expect(interest).toHaveValue("i0");
  81  |     await expect(page.getByRole("heading", {name: /Evaluating interest · .*Closed/})).toBeVisible();
  82  |   }
  83  |   await page.getByLabel("Matches status",{exact:true}).selectOption("closed");expect(await values(match)).toEqual(["","m0"]);await expect(match).toHaveValue("m0");
  84  |   await page.getByLabel("Matches status",{exact:true}).selectOption("all");
  85  |   await page.getByLabel("Interests status",{exact:true}).selectOption("blocked_by_active_match");expect(await values(interest)).toEqual(["","i2"]);
  86  |   await page.getByLabel("Interests status",{exact:true}).selectOption("all");
  87  |   await page.getByLabel("Filter workbench by event").selectOption("a");
  88  |   expect(await values(interest)).toEqual(["","i1","i5","i0","i2","i4"]);
  89  |   expect(await values(match)).toEqual(["","m1","m4","m5","m0","m2"]);
  90  |   await page.getByLabel("Mutual only",{exact:false}).check();
  91  |   expect(await values(interest)).toEqual(["","i1","i5","i0","i2","i4"]);
  92  |   await page.getByLabel("Interests status",{exact:true}).selectOption("contacts_released");expect(await values(interest)).toEqual(["","i4"]);
  93  |   if (info.project.name.endsWith("native-keyboard")) {
  94  |     await keyboardSelect(interest, 1, "i4");
  95  |     await expect(page.getByRole("heading", {name: /Evaluating interest · .*Contacts released/})).toBeVisible();
  96  |   }
  97  |   else {
  98  |     await interest.selectOption("i4");await expect(interest).toHaveValue("i4");
  99  |     await expect(page.getByRole("heading", {name: /Evaluating interest · .*Contacts released/})).toBeVisible();
  100 |   }
  101 |   await page.getByLabel("Filter workbench by event").selectOption("b");await expect(interest.locator("option")).toHaveCount(1);await expect(match.locator("option")).toHaveCount(1);
  102 |   await page.getByLabel("Mutual only",{exact:false}).uncheck();await page.getByLabel("Interests status",{exact:true}).selectOption("all");expect(await values(interest)).toEqual(["","i3"]);expect(await values(match)).toEqual(["","m3"]);
  103 |   await page.getByLabel("Filter workbench by event").selectOption("all");
  104 |   await page.screenshot({path:info.outputPath("priority-"+width+".png"),fullPage:true});
  105 |   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  106 |   expect(evidence.writes()).toBe(0);
  107 |   expect(evidence.errors).toEqual([]);
  108 | });
  109 | 
  110 | for (const width of [1440, 390]) {
  111 |   test("independent native select keyboard control " + width, async ({ page }) => {
```