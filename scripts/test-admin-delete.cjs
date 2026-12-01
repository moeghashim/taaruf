/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs');
const esbuild = require('esbuild');
const {chromium,expect} = require('@playwright/test');
(async()=>{
 const bundle=await esbuild.build({stdin:{contents:
 'import React from "react";import {createRoot} from "react-dom/client";import {ProfileDetail} from "./src/components/admin/profiles/profile-detail";'+
 'window.fetch=async()=>new Response(JSON.stringify({result:[]}));window.calls=0;window.closeCalls=0;window.confirmations=0;window.confirm=()=>{window.confirmations++;return true};'+
 'const root=createRoot(document.getElementById("root"));window.renderProfile=(archived)=>root.render(<ProfileDetail profile={{_id:"synthetic",_creationTime:1,name:"Synthetic",email:"synthetic@example.invalid",age:30,gender:"male",status:"approved",archivedAt:archived?1:undefined,imageUrls:[]}} onDelete={async()=>{window.calls++}} onClose={()=>{window.closeCalls++}} onUpdateNotes={async()=>{}} onUpdateStatus={async()=>{}} onSetPendingInformation={async()=>{}} onSetNonResponsive={async()=>{}}/>);window.renderProfile(true);',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},tsconfig:'tsconfig.json'});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:1000}});
 page.on('pageerror',error=>console.error(error));
 await page.route('**/*',route=>route.abort());await page.routeWebSocket('**/*',ws=>ws.close());
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const del=page.getByRole('button',{name:'Delete profile',exact:true});
 await expect(del).toBeDisabled();await expect(page.locator('#archived-delete-explanation')).toContainText('Do not restore availability just to delete');
 expect(await page.evaluate(()=>[window.calls,window.confirmations])).toEqual([0,0]);
 await page.evaluate(()=>window.renderProfile(false));await expect(del).toBeEnabled();
 await del.click();expect(await page.evaluate(()=>[window.calls,window.confirmations,window.closeCalls])).toEqual([1,1,1]);
 await page.evaluate(()=>window.renderProfile(true));await expect(del).toBeDisabled();
 const dir='/Users/moeghashim/taaruf/privateops/delete7402-browser';fs.mkdirSync(dir,{recursive:true});await page.screenshot({path:dir+'/'+width+'.png',fullPage:true});
 console.log('PASS archived guard, active delete, archive transition '+width);await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
