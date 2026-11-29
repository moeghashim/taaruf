import { test, expect } from "@playwright/test";
for(const width of [390,1280]) test("payment waiver notice "+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 const writes:string[]=[];
 await page.route("**/api/**",route=>{if(route.request().method()!=="GET")writes.push(route.request().url());return route.fulfill({json:{}});});
 await page.goto((process.env.PORTAL_BASE||"http://localhost:3687")+"/register");
 const note=page.getByRole("note",{name:"Financial hardship waiver"});
 await note.scrollIntoViewIfNeeded();
 await expect(note).toHaveText("Need a financial hardship waiver? Click ‘Proceed to payment ($10)’ below to create your profile. When Stripe opens, you can close it without paying while you request a waiver. Email 1plus1@plus1htx.org so we can process your application accordingly.");
 const link=note.getByRole("link",{name:"1plus1@plus1htx.org"});
 await expect(link).toHaveAttribute("href","mailto:1plus1@plus1htx.org");
 await link.focus();await expect(link).toBeFocused();
 const pay=page.getByRole("button",{name:"Proceed to payment ($10)"});
 await expect(pay).toBeEnabled();
 expect(await note.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await page.screenshot({path:"/Users/moeghashim/taaruf/privateops/hardship6875-"+width+".png"});
 expect(writes).toEqual([]);
});
