const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { chromium, expect } = require('@playwright/test');
const evidence = '~/.no-mistakes/evidence/01M92G1J1657VC0SYJJKQFQFVY';
const observations = [];
(async () => {
 fs.mkdirSync(evidence,{recursive:true});
 const contents = `import React, {useState} from 'react'; import {createRoot} from 'react-dom/client'; import {EventAudienceFields} from './src/components/admin/events/event-audience-editor';
 function Fixture(){const [count,setCount]=useState(382);const [loading,setLoading]=useState(false);const [disabled,setDisabled]=useState(false);const [value,setValue]=useState({visibility:'selected',selectedApplicantIds:[]});
 const rows=Array.from({length:count},(_,i)=>({_id:'synthetic-profile-'+(i+1),name:i===0?'Amina Example':'Synthetic Applicant '+(i+1),publicApplicantNumber:8000+i+1}));
 return <main data-admin style={{maxWidth:900,margin:'20px auto',padding:20}}><h1>Synthetic applicant picker review</h1><p>Real EventAudienceFields · disposable local data · no backend connected</p><section aria-label="Synthetic controls" style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:24}}><label>Fixture size <input aria-label="Fixture size" type="number" value={count} onChange={e=>{setCount(Number(e.target.value));setValue({visibility:'selected',selectedApplicantIds:[]})}}/></label><label><input type="checkbox" checked={loading} onChange={e=>setLoading(e.target.checked)}/>Loading fixture</label><label><input type="checkbox" checked={disabled} onChange={e=>setDisabled(e.target.checked)}/>Disable fields</label></section><EventAudienceFields value={value} onChange={setValue} applicants={loading?undefined:rows} disabled={disabled}/><output aria-label="Audience draft">{JSON.stringify(value)}</output></main>};createRoot(document.getElementById('root')).render(<Fixture/>);`;
 const bundle=await esbuild.build({stdin:{contents,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},tsconfig:'tsconfig.json'});
 const css=await esbuild.build({entryPoints:['src/app/globals.css'],conditions:['style'],bundle:true,write:false,loader:{'.woff2':'dataurl'}});
 const server=http.createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Applicant count synthetic review</title><style>'+css.outputFiles[0].text+'</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try {
 browser=await chromium.launch({channel:'chrome',headless:true});
 for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];const external=[];
 page.on('pageerror',e=>errors.push(e.message));
 const origin='http://127.0.0.1:'+server.address().port;
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(r.request().url()),r.abort()));
 await page.goto(origin);
 const available=page.getByRole('list',{name:'Available applicants'});const search=page.getByRole('searchbox');
 const status=page.locator('p[role=status]').last();
 const record=async(name)=>observations.push({width,name,status:await status.innerText(),renderedRows:await available.getByRole('listitem').count(),draft:await page.getByLabel('Audience draft').innerText()});
 for(const [count,expected,rows] of [[382,'Showing 30 of 382 applicants. Refine your search to find an applicant.',30],[31,'Showing 30 of 31 applicants. Refine your search to find an applicant.',30],[30,'30 applicants available',30],[2,'2 applicants available',2],[1,'1 applicant available',1]]){
 await page.getByLabel('Fixture size').fill(String(count));await expect(status).toHaveText(expected);await expect(available.getByRole('listitem')).toHaveCount(rows);await record('dataset '+count);
 if(count===382)await page.screenshot({path:path.join(evidence,'count8049-'+width+'-truncated.png'),fullPage:true});
 }
 await page.getByLabel('Fixture size').fill('382');
 for(const query of ['  AMINA  ','#8001','synthetic-profile-1']){
 await search.fill(query);
 // Profile IDs use substring matching: use the final unique ID to avoid 1/10/100 overlaps.
 if(query==='synthetic-profile-1')await search.fill('synthetic-profile-382');
 await expect(status).toHaveText('1 applicant available');await expect(available.getByRole('listitem')).toHaveCount(1);await record('search '+await search.inputValue());
 }
 await search.fill('Amina');const add=available.getByRole('button',{name:'Add #8001 · Amina Example',exact:true});await add.focus();await page.keyboard.press('Enter');
 await expect(page.getByRole('list',{name:'Selected applicants'})).toContainText('#8001 · Amina Example');
 await expect(status).toHaveText('No unselected applicants match. Try another name or number.');await expect(search).toHaveValue('Amina');await record('keyboard add excludes selected from search');
 await search.fill('');await expect(status).toHaveText('Showing 30 of 381 applicants. Refine your search to find an applicant.');await expect(available.getByRole('button',{name:'Add #8001 · Amina Example',exact:true})).toHaveCount(0);await record('selected exclusion from total');
 await page.screenshot({path:path.join(evidence,'count8049-'+width+'-selected.png'),fullPage:true});
 await page.getByRole('button',{name:'Remove #8001 · Amina Example',exact:true}).click();await expect(status).toContainText('Showing 30 of 382 applicants.');await record('remove restores total');
 await search.fill('no-such-applicant-zzz');await expect(status).toHaveText('No unselected applicants match. Try another name or number.');await expect(available.getByRole('listitem')).toHaveCount(0);await record('no search matches');
 await search.fill('');await page.getByLabel('Fixture size').fill('0');await expect(status).toHaveText('No unselected applicants match. Try another name or number.');await record('empty data');
 await page.getByLabel('Loading fixture').check();await expect(status).toHaveText('Loading applicants…');await record('loading');await page.getByLabel('Loading fixture').uncheck();
 await page.getByLabel('Fixture size').fill('2');await page.getByLabel('Disable fields').check();await expect(search).toBeDisabled();await expect(available.getByRole('button').first()).toBeDisabled();await record('disabled controls');await page.getByLabel('Disable fields').uncheck();
 await page.getByRole('combobox').selectOption('default');await expect(search).toHaveCount(0);await expect(page.getByText('Default keeps the existing event access rules.',{exact:false})).toBeVisible();
 await page.getByRole('combobox').selectOption('selected');await expect(status).toHaveText('2 applicants available');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 observations.push({width,name:'guards and isolation',defaultHidesPicker:true,disabledControls:true,noHorizontalOverflow:true,browserErrors:errors,externalRequests:external});
 await page.close();
 }
 }finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));fs.writeFileSync(path.join(evidence,'count8049-observations.json'),JSON.stringify(observations,null,2));}
 console.log(JSON.stringify({surface:'real EventAudienceFields in local HTTP React harness',syntheticCounts:[382,31,30,2,1,0],viewports:[1440,390],observations},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
