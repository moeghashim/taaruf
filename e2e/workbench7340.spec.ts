import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import { writeFile } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
 const blocked: string[] = [];
 await page.routeWebSocket("**/*", socket => {
  blocked.push(socket.url());
  socket.close();
 });
 // Establish a document origin so Chromium installs WebSocket interception.
 // Fulfill locally: this probe must not contact the app or any external host.
 const probePage = "http://127.0.0.1:3148/isolation-probe";
 await page.route(probePage, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Synthetic isolation probe</title>" }));
 await page.goto(probePage);
 const urls = ["ws://127.0.0.1:3148/isolation-probe", "wss://external.invalid/isolation-probe"];
 const outcomes = await page.evaluate(urls => Promise.all(urls.map(url => new Promise<string>(resolve => {
  const socket = new WebSocket(url);
  socket.onopen = () => resolve("opened");
  socket.onclose = () => resolve("closed");
 }))), urls);
 expect(outcomes).toEqual(["closed", "closed"]);
 expect(blocked.sort()).toEqual([...urls].sort());
 await page.unroute(probePage);
});

for (const width of [1440, 768, 641, 640, 390, 320]) test("independent ribbons, full counts and guarded actions " + width, async ({page, context}, info) => {
 await page.setViewportSize({width, height:1000});
 await context.addCookies([{name:"admin_token",value:crypto.createHash("sha256").update("synthetic-workbenchsynthetic-salt").digest("hex"),url:"http://127.0.0.1:3148"}]);
 const male={_id:"male",_creationTime:1,name:"Synthetic Brother",gender:"male",age:30,email:"m@example.invalid",publicApplicantNumber:1,activeMatchId:"released",status:"approved"};
 const female={...male,_id:"female",name:"Synthetic Sister",gender:"female",publicApplicantNumber:2};
 const interests=Array.from({length:1005},(_,n)=>({_id:"i"+n,eventId:n===1004?"b":"a",fromRegistrationId:"female",toRegistrationId:"male",fromRegistration:female,toRegistration:male,status:n===0?"new":"closed",source:"admin_entered",visibility:"internal_only",workbenchReview:{label:n===0?"Admin action — Share sister #2’s profile for review":"Closed"},match:null}));
 const matches: Record<string, unknown>[]=[{_id:"draft",maleRegistrationId:"male",femaleRegistrationId:"female",maleRegistration:male,femaleRegistration:female,status:"new",interestType:"admin_suggested",interest:null},{_id:"released",maleRegistrationId:"male",femaleRegistrationId:"female",maleRegistration:male,femaleRegistration:female,status:"contact_shared",contactGate:"contacts_released",interestType:"admin_suggested",interest:null}];
 const ordinary={_id:"ordinary",maleRegistrationId:"male",femaleRegistrationId:"female",maleRegistration:male,femaleRegistration:female,status:"reviewing",interestId:"i1004",interestType:"mutual_interest",interest:{...interests[1004],matchId:"ordinary"}};
 Object.assign(interests[1004],{matchId:"ordinary",workbenchReview:{label:"Waiting on brother #1 — Final approval (sister approved)"},match:ordinary});
 matches.push(ordinary);
 const writes: {name:string;args:Record<string,unknown>}[]=[]; let fail=false;
 await page.route("**/*",async route=>{
 const url=new URL(route.request().url()); if(url.hostname!=="127.0.0.1")return route.abort();
 if(!url.pathname.startsWith("/api/"))return route.continue();
 if(url.pathname!=="/api/admin/bridge")return route.fulfill({json:{}});
 const {name,kind,args}=route.request().postDataJSON();
 if(kind==="mutation"){writes.push({name,args});return route.fulfill({json:{result:args.id}});}
 if(fail&&name==="matches.workbenchPage")return route.fulfill({status:503,json:{}});
 let result:unknown=[];
 if(name==="registrations.getAll")result=[male,female];
 if(name==="interests.getAll")result=interests;
 if(name==="events.profileFilterCatalog")result={page:["a","b","empty"].map(_id=>({_id,title:"Event "+_id,startsAt:1})),isDone:true,continueCursor:""};
 if(name==="matches.workbenchPage")result={page:matches,isDone:true,continueCursor:""};
 return route.fulfill({json:{result}});
 });
 await page.goto("/admin/workbench");
 await expect(page.getByText("Select an interest or match to review.", {exact:true})).toHaveCount(0);
 await expect(page.getByText("No reciprocal submissions recorded for this event.", {exact:true})).toHaveCount(0);
 for (const title of ["Interests", "Matches"]) {
  const region=page.getByRole("region",{name:title,exact:true});
  await expect(region.getByRole("heading",{name:title,exact:true})).toHaveCSS("font-size",width <= 768 ? "14px" : "13px");
  expect(await region.getByRole("heading",{name:title,exact:true}).evaluate(e=>getComputedStyle(e).fontFamily)).toContain("Inter Tight");
  for(const select of await region.locator("select").all()) {expect((await select.boundingBox())!.height).toBeGreaterThanOrEqual(44);await expect(select).toHaveCSS("border-top-width","1px");}
  await expect(region.getByText("Profile not found.",{exact:true})).toHaveCount(0);
 }
 const ir=page.getByRole("region",{name:"Interests",exact:true}), mr=page.getByRole("region",{name:"Matches",exact:true});
 await expect(page.getByRole("region",{name:"Event filter"})).toContainText("1005 interests · 3 matches");
 await expect(ir.getByLabel("Select interest",{exact:true}).locator("option")).toHaveCount(1006);
 await ir.getByLabel("Interests status").selectOption("new");
 await ir.getByLabel("Select interest",{exact:true}).selectOption("i0");
 await expect(ir.getByRole("region",{name:"Requester",exact:true})).toContainText("Synthetic Sister");
 await expect(ir.getByRole("button",{name:"Share requester profile",exact:true})).toBeVisible();
 await expect(ir).toContainText("Initial bio review");
 await expect(ir.getByRole("region",{name:"Target",exact:true})).toContainText("Synthetic Brother");
 await mr.getByLabel("Select match",{exact:true}).selectOption("draft");
 await expect(ir.getByLabel("Select interest",{exact:true})).toHaveValue("i0");
 await ir.getByLabel("Select interest",{exact:true}).selectOption("");
 await expect(ir.getByRole("region",{name:"Requester",exact:true})).toHaveCount(0);
 await expect(ir.getByRole("button",{name:"Close interest",exact:true})).toHaveCount(0);
 await expect(mr.getByLabel("Select match",{exact:true})).toHaveValue("draft");
 await ir.getByLabel("Interests status").focus();await page.keyboard.press("Tab");
 await expect(ir.getByLabel("Select interest",{exact:true})).toBeFocused();
 await expect(ir.getByLabel("Select interest",{exact:true})).toHaveCSS("outline-width","2px");
 await ir.getByLabel("Select interest",{exact:true}).selectOption("i0");
 await expect(mr.getByRole("button",{name:"Decline match",exact:true})).toBeVisible();
 await expect(mr.getByRole("button",{name:"Pause match",exact:true})).toHaveCount(0);
 page.once("dialog",d=>d.dismiss());await mr.getByRole("button",{name:"Decline match",exact:true}).click();expect(writes).toHaveLength(0);
 await mr.getByLabel("Select match",{exact:true}).selectOption("released");
 await expect(mr.getByRole("button",{name:"Pause match",exact:true})).toBeVisible();
 await expect(mr.getByRole("button",{name:"Close match",exact:true})).toBeVisible();
 await expect(mr.getByRole("button",{name:"Decline match",exact:true})).toHaveCount(0);
 page.once("dialog",d=>d.accept());await mr.getByRole("button",{name:"Close match",exact:true}).click();
 await expect.poll(()=>writes.length).toBe(1);expect(writes[0]).toMatchObject({name:"matches.updateStatus",args:{id:"released",status:"closed",closedReason:"admin_closed"}});
 await expect(page.getByRole("status").filter({hasText:"Close match completed."})).toBeVisible();
 await mr.getByLabel("Select match",{exact:true}).selectOption("ordinary");
 await expect(mr).toContainText("Final approval | Waiting on brother");
 await expect(mr.getByText("Other active match:", {exact:true}).first()).toBeVisible();
 await mr.getByLabel("Matches status").selectOption("contact_shared");
 await page.getByLabel("Filter workbench by event").selectOption("b");
 await expect(mr.getByLabel("Matches status")).toHaveValue("contact_shared");
 await expect(mr.getByLabel("Matches status").locator("option:checked")).toHaveText("Contact Shared (0)");
 await expect(ir.getByLabel("Interests status")).toHaveValue("new");
 await expect(ir.getByLabel("Interests status").locator("option:checked")).toHaveText("New (0)");
 await expect(mr).toContainText("No matches match these filters");
 await expect(ir).toContainText("No interests match these filters");
 await page.getByLabel("Filter workbench by event").selectOption("a");
 await ir.getByLabel("Select interest",{exact:true}).selectOption("i0");
 await expect(ir.getByText("Another active match exists outside this filter.", {exact:true}).first()).toBeVisible();
 await expect(ir.getByText("Contacts already released in an active connection. A second release is blocked.", {exact:true}).first()).toBeVisible();
 await expect(ir.locator("details[open]")).toHaveCount(0);
 await page.getByLabel("Filter workbench by event").selectOption("all");
 await mr.getByLabel("Matches status").selectOption("all");
 await mr.getByLabel("Select match",{exact:true}).selectOption("ordinary");
 await ir.getByLabel("Select interest",{exact:true}).selectOption("i0");
 await page.evaluate(()=>window.scrollTo(0,0));
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
 await page.screenshot({path:info.outputPath("ribbons.png"),fullPage:true});
 expect(await page.locator("body").evaluate(el=>el.scrollWidth<=innerWidth)).toBe(true);
 await page.getByLabel("Filter workbench by event").selectOption("matchmaker");
 await expect(page.getByRole("region",{name:"Event filter"})).toContainText("0 interests · 2 matches");
 await expect(ir.getByLabel("Select interest",{exact:true})).toHaveValue("");
 await mr.getByLabel("Matches status").selectOption("new");await expect(mr.getByLabel("Select match",{exact:true}).locator("option")).toHaveCount(2);
 await mr.getByLabel("Select match",{exact:true}).focus();await expect(mr.getByLabel("Select match",{exact:true})).toBeFocused();await mr.getByLabel("Select match",{exact:true}).selectOption("draft");await mr.getByRole("button",{name:"Decline match",exact:true}).focus();page.once("dialog",d=>d.dismiss());await page.keyboard.press("Enter");expect(writes).toHaveLength(1);
 Object.assign(interests[0],{mutual:{state:"open",submissions:[]}});
 Object.assign(interests[1004],{workbenchReview:null});
 await page.getByLabel("Filter workbench by event").selectOption("all");
 await mr.getByLabel("Matches status").selectOption("all");
 await mr.getByLabel("Select match",{exact:true}).selectOption("ordinary");
 await page.evaluate(()=>window.dispatchEvent(new Event("admin-data-refresh")));
 await expect(mr).toContainText("Status unavailable | Admin check: refresh review details");
 await ir.getByLabel("Select interest",{exact:true}).selectOption("i0");
 await expect(ir.getByText("Mutual interest · Open",{exact:true})).toBeVisible();
 fail=true;await page.evaluate(()=>window.dispatchEvent(new Event("admin-data-refresh")));await expect(page.getByRole("alert").filter({hasText:"Workbench data unavailable"})).toBeVisible();
 fail=false;await page.getByRole("button",{name:"Retry",exact:true}).click();await expect(mr).toBeVisible();
});

// Oracle: the approved workbench contract distinguishes prior disclosure from
// explicit pending gates, and admin closure from a participant's decision.
// This browser regression rejects a paused legacy match offering admin Decline.
test("legacy disclosure, guarded requests and incomplete synthetic records", async ({ page, context }, info) => {
 await page.setViewportSize({ width: 1440, height: 1000 });
 await context.addCookies([{ name: "admin_token", value: crypto.createHash("sha256").update("synthetic-workbenchsynthetic-salt").digest("hex"), url: "http://127.0.0.1:3148" }]);
 const brother = { _id: "brother", _creationTime: 1, name: "Synthetic Brother", gender: "male", age: 30, publicApplicantNumber: 71, status: "approved" };
 const sister = { ...brother, _id: "sister", name: "Synthetic Sister", gender: "female", publicApplicantNumber: 72 };
 const interest = (id: string, extra: Record<string, unknown> = {}) => ({ _id: id, eventId: "event", fromRegistrationId: "sister", toRegistrationId: "brother", fromRegistration: sister, toRegistration: brother, status: "active", visibility: "internal_only", workbenchReview: { label: "Waiting on sister #72 — Initial bio decision" }, match: null, ...extra });
 const match = (id: string, extra: Record<string, unknown> = {}) => ({ _id: id, maleRegistrationId: "brother", femaleRegistrationId: "sister", maleRegistration: brother, femaleRegistration: sister, status: "paused", interestType: "mutual_interest", interestId: id + "-interest", interest: interest(id + "-interest", { matchId: id }), ...extra });
 const matches = [match("legacy"), match("pending", { contactGate: "pending_admin_approval" }), match("ready", { status: "reviewing", contactGate: "pending_admin_approval" }), match("terminal", { status: "closed", contactGate: "contacts_released" }), match("missing", { maleRegistration: null, femaleRegistration: null, interest: null }), match("orphan", { interestType: "admin_suggested", interest: null })];
 const interests = [interest("sister-share"), interest("close"), ...matches.filter(m => m.interest).map(m => ({ ...m.interest!, legacyContactsReleased: m._id === "legacy" || m._id === "pending" }))];
 const writes: { path: string; body: Record<string, unknown> }[] = [];
 let releaseLoading!: () => void;
 const loading = new Promise<void>(resolve => { releaseLoading = resolve; });
 const cursors: unknown[] = [];
 await page.route("**/*", async route => {
  const url = new URL(route.request().url());
  if (url.hostname !== "127.0.0.1") return route.abort();
  if (!url.pathname.startsWith("/api/")) return route.continue();
  const body = route.request().postDataJSON();
  if (!body) return route.fulfill({ json: {} });
  if (url.pathname !== "/api/admin/bridge" || body.kind === "mutation") {
   writes.push({ path: url.pathname, body });
   return route.fulfill({ json: { result: body.args?.id } });
  }
  let result: unknown = [];
  if (body.name === "registrations.getAll") result = [brother, sister];
  if (body.name === "interests.getAll") result = interests;
  if (body.name === "events.profileFilterCatalog") result = { page: [{ _id: "event", title: "Synthetic event", startsAt: 1 }], isDone: true, continueCursor: "" };
  if (body.name === "matches.workbenchPage") {
   await loading;
   const cursor = body.args.paginationOpts.cursor;
   cursors.push(cursor);
   result = cursor === null ? { page: matches.slice(0, 2), isDone: false, continueCursor: "second" } : { page: matches.slice(2), isDone: true, continueCursor: "" };
  }
  return route.fulfill({ json: { result } });
 });
 await page.goto("/admin/workbench");
 await expect(page.getByText("Loading...", { exact: true })).toBeVisible();
 releaseLoading();
 const ir = page.getByRole("region", { name: "Interests", exact: true });
 const mr = page.getByRole("region", { name: "Matches", exact: true });
 const pick = mr.getByLabel("Select match", { exact: true });
 await expect(page.getByRole("region", { name: "Event filter" })).toContainText("6 interests · 6 matches");
 expect(cursors).toContain("second");
 expect((await ir.boundingBox())!.y).toBeLessThan((await mr.boundingBox())!.y);
 await pick.selectOption("legacy");
 await expect(mr.getByRole("button", { name: "Close match", exact: true })).toBeVisible();
 await expect(mr.getByRole("button", { name: "Decline match", exact: true })).toHaveCount(0);
 await expect(mr.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
 await page.evaluate(() => window.scrollTo(0, 0));
 await page.screenshot({ path: info.outputPath("legacy-paused.png"), fullPage: true });
 await pick.selectOption("pending");
 await expect(mr.getByRole("button", { name: "Close match", exact: true })).toHaveCount(0);
 await expect(mr.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
 page.once("dialog", d => d.accept());
 await mr.getByRole("button", { name: "Decline match", exact: true }).click();
 await expect.poll(() => writes.length).toBe(1);
 expect(writes[0].body).toMatchObject({ kind: "mutation", name: "matches.updateStatus", args: { id: "pending", status: "declined", closedReason: "admin_declined" } });
 await ir.getByLabel("Select interest", { exact: true }).selectOption("close");
 page.once("dialog", d => d.dismiss());
 await ir.getByRole("button", { name: "Close interest", exact: true }).click();
 expect(writes).toHaveLength(1);
 page.once("dialog", d => d.accept());
 await ir.getByRole("button", { name: "Close interest", exact: true }).click();
 await expect.poll(() => writes.length).toBe(2);
 expect(writes[1].body).toMatchObject({ kind: "mutation", name: "interests.updateStatus", args: { id: "close", status: "closed" } });
 await expect(page.getByRole("status").filter({ hasText: "Interest closed by admin." })).toBeVisible();
 await ir.getByLabel("Select interest", { exact: true }).selectOption("sister-share");
 await ir.getByRole("button", { name: "Share requester profile", exact: true }).click();
 await expect.poll(() => writes.length).toBe(3);
 expect(writes[2]).toEqual({ path: "/api/admin/female-review", body: { action: "create", interestId: "sister-share" } });
 await expect(ir.getByRole("status").filter({ hasText: "Requester profile shared" })).toBeVisible();
 await pick.selectOption("ready");
 await expect(mr.getByRole("button", { name: "Share contacts", exact: true })).toBeVisible();
 page.once("dialog", d => d.dismiss());
 await mr.getByRole("button", { name: "Share contacts", exact: true }).click();
 expect(writes).toHaveLength(3);
 await pick.selectOption("terminal");
 for (const name of ["Decline match", "Close match", "Pause match", "Share contacts"]) await expect(mr.getByRole("button", { name, exact: true })).toHaveCount(0);
 await pick.selectOption("missing");
 await expect(mr.getByRole("region", {name:"Requester",exact:true})).toBeVisible();
 await expect(mr).toContainText("Status unavailable | Admin check: refresh review details");
 await page.getByLabel("Filter workbench by event").selectOption("matchmaker");
 await expect(page.getByRole("region", { name: "Event filter" })).toContainText("0 interests · 0 matches");
 await writeFile(info.outputPath("synthetic-action-requests.json"), JSON.stringify(writes, null, 2));
 await info.attach("synthetic-action-requests", { body: JSON.stringify(writes, null, 2), contentType: "application/json" });
});
