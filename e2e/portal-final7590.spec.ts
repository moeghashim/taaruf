import { test, expect } from '@playwright/test';
for(const width of [390,1280]) for(const role of ['brother','sister']) for(const token of [false,true]) test(role+' '+width+' token='+token,async({page},info)=>{
 await page.setViewportSize({width,height:950}); let approved=false; let both=false; let posts=0;
 await page.routeWebSocket('**/*',s=>s.close());
 await page.route('**/*',async route=>{
 const u=new URL(route.request().url()); if(u.hostname!=='127.0.0.1')return route.abort();
 if(!u.pathname.startsWith('/api/'))return route.continue();
 if(u.pathname!=='/api/applicant/female-review')return route.fulfill({json:{}});
 if(route.request().method()==='POST'){posts++;approved=true;return route.fulfill({json:{success:true}});}
 const row={interestId:'synthetic',role,state:'in_review',ownAction:approved?null:'review',ownActionStage:approved?null:'final',ownDecision:approved?'approved':'pending',canView:true,approvalNote:approved?(both?'both_approved':role==='brother'?'awaiting_sister':'awaiting_brother'):null};
 return route.fulfill({json:u.searchParams.has('interestId')?{...row,profile:{label:'Synthetic profile',shareableBio:'Synthetic bio',imageUrls:[]}}:{page:[row],isDone:true,continueCursor:''}});
 });
 await page.goto('/dashboard?femaleReview=synthetic'+(token?'&reviewToken='+'a'.repeat(64):''));
 await page.getByRole('button',{name:'Approve',exact:true}).click();
 await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible(); expect(posts).toBe(1);
 await page.reload(); await expect(page.getByText(/We’re waiting for the/).last()).toBeVisible();
 both=true; await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByText('You’ve both given final approval. Our team will review the match before sharing contact details.',{exact:true}).last()).toBeVisible();
 await expect(page.locator('#contact-details')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('status.png'),fullPage:true});
 await page.reload();await expect(page.getByText(/You’ve both given final approval/).last()).toBeVisible();
});

test('background history refresh preserves loaded pages and focused link',async({page})=>{
 let reads=0; const row=(id:string)=>({interestId:id,role:'brother',state:'in_review',ownDecision:'approved',ownAction:null,canView:true,approvalNote:'awaiting_sister'});
 await page.route('**/api/**',async route=>{const u=new URL(route.request().url());reads++;if(reads>2)await new Promise(r=>setTimeout(r,100));const second=u.searchParams.get('cursor')==='second';return route.fulfill({json:{page:[row(second?'r2':'r1')],continueCursor:second?'':'second',isDone:second}});});
 await page.clock.install();await page.goto('/dashboard');await page.getByRole('button',{name:'Load more reviews'}).click();
 const link=page.locator('a[href="/dashboard?femaleReview=r2"]');await expect(link).toBeVisible();await link.focus();
 await page.clock.fastForward(11000);await expect.poll(()=>reads).toBeGreaterThanOrEqual(4);
 await expect(link).toBeFocused();await expect(page.locator('a[href="/dashboard?femaleReview=r1"]')).toBeVisible();
});
test('contact refresh does not steal focus on each poll',async({page})=>{
 let reads=0;const row={interestId:'r1',role:'brother',state:'contacts_released',ownDecision:'approved',canView:true,ownAction:null};
 await page.route('**/api/**',route=>{const u=new URL(route.request().url());if(u.searchParams.has('interestId')){reads++;return route.fulfill({json:{...row,profile:{label:'Synthetic',email:'synthetic@example.invalid',phone:'5550100',imageUrls:[]}}});}return route.fulfill({json:{page:[row],isDone:true,continueCursor:''}});});
 await page.clock.install();await page.goto('/dashboard?femaleReview=r1#contact-details');await expect(page.locator('#contact-details')).toBeVisible();
 const link=page.getByRole('link',{name:'Return to your applicant portal'});await link.focus();const before=reads;
 await page.clock.fastForward(11000);await expect.poll(()=>reads).toBeGreaterThan(before);await expect(link).toBeFocused();
});
