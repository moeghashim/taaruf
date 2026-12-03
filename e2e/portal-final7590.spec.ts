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
 const beforeFocus=reads;await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
 await expect.poll(()=>reads).toBeGreaterThanOrEqual(beforeFocus+2);await expect(link).toBeFocused();
});
test('contact refresh does not steal focus on each poll',async({page})=>{
 let reads=0;const row={interestId:'r1',role:'brother',state:'contacts_released',ownDecision:'approved',canView:true,ownAction:null};
 await page.route('**/api/**',route=>{const u=new URL(route.request().url());if(u.searchParams.has('interestId')){reads++;return route.fulfill({json:{...row,profile:{label:'Synthetic',email:'synthetic@example.invalid',phone:'5550100',imageUrls:[]}}});}return route.fulfill({json:{page:[row],isDone:true,continueCursor:''}});});
 await page.clock.install();await page.goto('/dashboard?femaleReview=r1#contact-details');await expect(page.locator('#contact-details')).toBeVisible();
 const link=page.getByRole('link',{name:'Return to your applicant portal'});await link.focus();const before=reads;
 await page.clock.fastForward(11000);await expect.poll(()=>reads).toBeGreaterThan(before);await expect(link).toBeFocused();
});

// Oracle: a newer focus read must finish loading, even when the initial read is superseded.
test('focus refresh superseding initial history load completes loading',async({page})=>{
 let reads=0;let releaseFirst!:()=>void;const firstGate=new Promise<void>(resolve=>{releaseFirst=resolve;});
 await page.route('**/api/**',async route=>{const n=++reads;if(n===1)await firstGate;return route.fulfill({json:{page:[{interestId:'r1',role:'brother',state:'in_review',ownDecision:'approved',ownAction:null,canView:true,approvalNote:'awaiting_sister'}],isDone:true,continueCursor:''}});});
 await page.goto('/dashboard');await expect.poll(()=>reads).toBe(1);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>reads).toBeGreaterThan(1);releaseFirst();
 await expect(page.locator('a[href="/dashboard?femaleReview=r1"]')).toBeVisible();
 await expect(page.getByText('Loading reviews…',{exact:true})).toHaveCount(0);
});

// Oracle: failed refresh hides stale history, backs off, then recovers without manual reload.
test('history refresh failure backs off and recovers automatically',async({page})=>{
 let reads=0;await page.route('**/api/**',route=>{reads++;return reads===2?route.fulfill({status:503,json:{error:'Synthetic outage'}}):route.fulfill({json:{page:[{interestId:'r1',role:'brother',state:'in_review',ownDecision:'approved',ownAction:null,canView:true,approvalNote:'awaiting_sister'}],isDone:true,continueCursor:''}});});
 await page.clock.install();await page.goto('/dashboard');const link=page.locator('a[href="/dashboard?femaleReview=r1"]');await expect(link).toBeVisible();
 await page.clock.fastForward(11000);await expect(page.getByRole('alert').filter({hasText:'Synthetic outage'})).toContainText('Synthetic outage');await expect(link).toHaveCount(0);
 await page.clock.fastForward(10000);expect(reads).toBe(2);
 await page.clock.fastForward(11000);await expect(link).toBeVisible();expect(reads).toBe(3);await expect(page.getByRole('alert').filter({hasText:'Synthetic outage'})).toHaveCount(0);
});

for (const role of ['brother', 'sister']) for (const token of [false, true]) test('unconfirmed status preserves authorized final controls ' + role + ' token=' + token, async ({page}) => {
  await page.routeWebSocket('**/*', socket => socket.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname !== '/api/applicant/female-review') return route.fulfill({json: {}});
    const row = {interestId: 'synthetic', role, state: 'in_review', ownAction: 'review', ownActionStage: 'final', ownDecision: 'pending', canView: true, connectionNotice: 'unconfirmed', approvalNote: null};
    return route.fulfill({json: url.searchParams.has('interestId') ? {...row, profile: {label: 'Synthetic profile', shareableBio: 'Synthetic bio', imageUrls: []}} : {page: [row], isDone: true, continueCursor: ''}});
  });
  await page.goto('/dashboard?femaleReview=synthetic' + (token ? '&reviewToken=' + 'a'.repeat(64) : ''));
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.getByRole('button', {name: 'Approve', exact: true})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Decline', exact: true})).toBeVisible();
    await expect(page.getByText('The current approval status could not be confirmed. Contact the team before taking another step.', {exact: true}).last()).toBeVisible();
    await expect(page.getByText(/You’ve both given final approval|Your final approval has been recorded/)).toHaveCount(0);
    await expect(page.locator('#contact-details')).toHaveCount(0);
  }
});
