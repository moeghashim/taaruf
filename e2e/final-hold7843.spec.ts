import { test, expect } from '@playwright/test';
// Synthetic browser contract tests: every network write is intercepted, never live applicant data.
for (const role of ['brother', 'sister']) for (const width of [390, 1280]) test(role + ' explicit final, held revocation, reopen and private close ' + width, async ({page}, info) => {
 await page.setViewportSize({width,height:950});
 const posts: Record<string, unknown>[]=[];
 let holdStatus: 'held'|'reopen_available'|null=null, approved=false, closed=false;
 await page.routeWebSocket('**/*', socket=>socket.close());
 await page.route('**/*', async route=>{
  const req=route.request(), url=new URL(req.url());
  if(url.hostname!=='127.0.0.1') return route.abort();
  if(!url.pathname.startsWith('/api/')) return route.continue();
  if(req.method()==='POST'){
   const body=req.postDataJSON();posts.push(body);
   if(body.action==='reopen_connection'){holdStatus=null;approved=false;}
   else if(body.action==='close_connection'){closed=true;approved=false;}
   else approved=true;
   return route.fulfill({json:{success:true}});
  }
  if(url.pathname!=='/api/applicant/female-review')return route.fulfill({json:{}});
  const row={interestId:'synthetic',role,state:closed?'closed':'in_review',holdStatus,canCloseCommitment:approved&&!holdStatus,ownAction:approved||holdStatus||closed?null:'review',ownActionStage:'final',ownDecision:approved?'approved':'pending',canView:!holdStatus&&!closed};
  // Intentionally include a stale profile in held payload: UI must not render it.
  return route.fulfill({json:url.searchParams.has('interestId')?{...row,profile:{label:'Synthetic profile',shareableBio:'Private synthetic bio',imageUrls:[]}}:{page:[row],isDone:true,continueCursor:''}});
 });
 await page.goto('/dashboard?femaleReview=synthetic&reviewToken='+'a'.repeat(64));
 await page.getByRole('button',{name:'Approve',exact:true}).click();
 const ribbon=page.getByRole('region',{name:'Before you give final approval'});
 await expect(ribbon).toBeFocused();expect(posts).toHaveLength(0);
 await expect(ribbon).toContainText('none are removed');
 await ribbon.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(ribbon).toHaveCount(0);expect(posts).toHaveLength(0);
 await expect(page.getByRole('button',{name:'Approve',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'Approve',exact:true}).click();
 await page.screenshot({path:info.outputPath('confirmation.png'),fullPage:true});
 await page.getByRole('button',{name:'Confirm final approval',exact:true}).click();
 await expect.poll(()=>posts.length).toBe(1);expect(posts[0].confirmationAcknowledged).toBe(true);
 await expect(page.getByRole('button',{name:'Close connection',exact:true})).toBeVisible();
 holdStatus='held';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.getByText('Private synthetic bio',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Currently unavailable'})).toBeVisible();
 await expect(page.getByRole('button',{name:/^(Approve|Accept|Reopen connection)$/})).toHaveCount(0);
 holdStatus='reopen_available';await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.getByRole('button',{name:'Reopen connection',exact:true}).click();
 await expect(page.getByRole('button',{name:'Approve',exact:true})).toBeVisible();
 expect(posts[1]).toEqual({action:'reopen_connection',interestId:'synthetic'});
 await page.getByRole('button',{name:'Approve',exact:true}).click();
 await page.getByRole('button',{name:'Confirm final approval',exact:true}).click();
 await page.getByRole('button',{name:'Close connection',exact:true}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await expect(page.getByRole('button',{name:'Continue with reason'})).toBeDisabled();
 await page.getByLabel('Reason (required)').fill('Private synthetic reason');
 await page.getByRole('button',{name:'Continue with reason'}).click();
 await expect.poll(()=>posts.length).toBe(4);
 expect(posts[3]).toMatchObject({action:'close_connection',decisionNote:'Private synthetic reason'});
 await expect(page.getByText('Private synthetic reason',{exact:true})).toHaveCount(0);
 await expect(page.locator('#contact-details')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const trigger of ['focus','poll'])test('bearer share clears revoked profile and loaded photos on '+trigger,async({page})=>{
 let revoked=false,reads=0;
 const profile={share:{includeImages:true,status:'shared',owner:{age:30,gender:'female',maritalStatus:'single',education:'College',job:'PRIVATE_JOB',ethnicity:'Test',prayerCommitment:'always',hijabResponse:'yes',spouseRequirement1:'PRIVATE_REQUIREMENT',spouseRequirement2:'',spouseRequirement3:'',shareableBio:'PRIVATE_BIO',photoSharingPermission:'yes',imageUrls:['/api/synthetic-photo']},recipient:{name:'Synthetic recipient'}}};
 await page.clock.install();
 await page.routeWebSocket('**/*',socket=>socket.close());
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname!=='127.0.0.1')return route.abort();
  if(url.pathname==='/api/share/stale'){reads++;return route.fulfill({status:revoked?404:200,json:revoked?{error:'Shared profile not found'}:profile,headers:{'Cache-Control':'private, no-store'}});}
  if(url.pathname==='/api/synthetic-photo')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=','base64')});
  if(url.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 await page.goto('/share/stale');
 await expect(page.getByText('PRIVATE_BIO',{exact:true})).toBeVisible();
 await expect(page.getByText('PRIVATE_REQUIREMENT',{exact:true})).toBeVisible();
 const photo=page.getByRole('img',{name:'Profile image 1',exact:true});
 await expect(photo).toBeVisible();
 await expect.poll(()=>photo.evaluate((element:HTMLImageElement)=>element.complete&&element.naturalWidth>0)).toBe(true);
 const initialReads=reads;
 revoked=true;
 if(trigger==='focus')await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 else await page.clock.fastForward(10001);
 await expect(page.getByText('Shared profile not found',{exact:true})).toBeVisible();
 expect(reads).toBeGreaterThan(initialReads);
 for(const text of ['PRIVATE_BIO','PRIVATE_REQUIREMENT','PRIVATE_JOB'])await expect(page.getByText(text,{exact:true})).toHaveCount(0);
 await expect(photo).toHaveCount(0);
});
