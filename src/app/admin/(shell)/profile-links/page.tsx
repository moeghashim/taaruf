"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
type Applicant={id:string;name:string;number:number;photosEligible:boolean};
type Grant={id:string;source:"v2"|"legacy";applicantName:string|null;applicantNumber:number|null;fields:string[];createdAt:number;createdBy:string|null;expiresAt:number;status:string;photos:string};
type Position={source:"v2"|"legacy";cursor:string|null};
function LinkRegister(){
 const [search,setSearch]=useState("");const [history,setHistory]=useState(false);const [grants,setGrants]=useState<Grant[]>([]);const [next,setNext]=useState<Position|null>(null);const [position,setPosition]=useState<Position>({source:"v2",cursor:null});const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 async function load(pos:Position,term=search,past=history){setBusy(true);setError("");try{const result=await request("list",{...pos,search:term,history:past});setGrants(result.page);setNext(result.next);setPosition(pos);}catch{setError("Unable to load links. Try again.");}finally{setBusy(false);}}
 useEffect(()=>{
  let mounted=true;
  request("list",{}).then(result=>{if(mounted){setGrants(result.page);setNext(result.next);}}).catch(()=>{if(mounted)setError("Unable to load links. Try again.");});
  return ()=>{mounted=false;};
 },[]);
 return <section><h2 className="mb-4 font-serif text-2xl">Existing links</h2><p className="mb-4 text-sm">All applicants, including legacy links. Revoke immediately if consent is withdrawn. Previously viewed information cannot be recalled.</p>
 <form className="flex flex-wrap gap-3" onSubmit={e=>{e.preventDefault();void load({source:"v2",cursor:null});}}><label>Search links by name or applicant number<Input value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={history} onChange={e=>{setHistory(e.target.checked);void load({source:"v2",cursor:null},search,e.target.checked);}}/>Show expired, revoked and unavailable history</label><Button type="submit" disabled={busy}>Search links</Button><Button type="button" disabled={busy} onClick={()=>void load(position)}>Refresh links</Button></form>
 {error&&<p role="status">{error}</p>}{!busy&&grants.length===0&&<p>No matching links on this page.</p>}
 <ul className="divide-y">{grants.map(g=><li className="flex flex-wrap items-center justify-between gap-3 py-4" key={g.id}><div><p>#{g.applicantNumber??"Unknown"} · {g.applicantName??"Unknown applicant"} · {g.source==="legacy"?"Legacy":"V2"}</p><p>{g.fields.map(f=>labels[f as Field]??f).join(", ")}</p><p className="text-sm">Created {new Date(g.createdAt).toLocaleString()} · Creator: {g.createdBy==="authenticated_shared_admin"?"Shared admin": "Unknown"}</p><p className="text-sm">{g.status} · Expires {new Date(g.expiresAt).toLocaleString()} · Photos: {g.photos}</p></div><Button variant="outline" disabled={busy||g.status==="revoked"} onClick={()=>{if(window.confirm(`Revoke the ${g.source} link for applicant #${g.applicantNumber??"Unknown"}? This immediately withdraws access.`))void (async()=>{setBusy(true);try{await request("revoke",{id:g.id,confirmed:true});await load(position);}catch{setError("Unable to revoke link. Try again.");setBusy(false);}})();}}>Revoke</Button></li>)}</ul>
 <Button disabled={busy||!next} onClick={()=>{if(next)void load(next);}}>Next links page</Button></section>;
}
const labels={name:"Name",bio:"Bio",career:"Career",lookingFor:"What they’re looking for",photos:"Photos"};
type Field=keyof typeof labels;
async function request(action:string,args:object){const response=await fetch("/api/admin/profile-links",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...args}),cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Request failed. Try again.");return data;}
export default function ProfileLinks(){
 const [number,setNumber]=useState("");const [applicant,setApplicant]=useState<Applicant|null>(null);
 const [fields,setFields]=useState<Field[]>([]);const [days,setDays]=useState(1);const [consent,setConsent]=useState(false);const [photoConsent,setPhotoConsent]=useState(false);const [statement,setStatement]=useState("");
 const [preview,setPreview]=useState<{profile:Record<string,string|string[]|null>;photoCount:number;photos:string[]}|null>(null);const [url,setUrl]=useState("");const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 async function run(work:()=>Promise<void>){setBusy(true);setMessage("");try{await work();}catch(e){setMessage(e instanceof Error?e.message:"Request failed. Try again.");}finally{setBusy(false);}}
 const invalidate=()=>{setPreview(null);setUrl("");setConsent(false);setPhotoConsent(false);};
 useEffect(()=>()=>{preview?.photos.forEach(url=>URL.revokeObjectURL(url));},[preview]);
 return <main className="mx-auto max-w-4xl space-y-8 p-4 sm:p-8">
 <header><h1 className="font-serif text-4xl">Make a link</h1><p className="mt-3 max-w-prose text-sm">Share only the applicant’s authorized fields for a limited time. Anyone with the link can view it. No email is sent.</p></header>
 <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();void run(async()=>{setApplicant(null);invalidate();setFields([]);setStatement("");const found=await request("search",{number:Number(number)});if(!found){setMessage("No eligible applicant found. Check the public applicant number.");return;}setApplicant(found);});}}>
 <label className="space-y-2">Applicant number<Input type="number" min="1" required value={number} onChange={e=>setNumber(e.target.value)} placeholder="Public applicant #"/></label><Button className="btn btn-primary" disabled={busy} type="submit">Find applicant</Button></form>
 {message&&<p role="status" className="text-sm">{message}</p>}
 {applicant&&<><h2 className="font-serif text-2xl">#{applicant.number} · {applicant.name}</h2>
 <fieldset disabled={busy} className="space-y-3"><legend className="mb-3 font-semibold">Choose what the recipient can see</legend>{(Object.keys(labels) as Field[]).map(field=><label key={field} className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-current" checked={fields.includes(field)} disabled={field==="photos"&&!applicant.photosEligible} onChange={e=>{invalidate();setFields(e.target.checked?[...fields,field]:fields.filter(f=>f!==field));}}/>{labels[field]}{field==="photos"&&!applicant.photosEligible&&" — current photo permission does not allow sharing"}</label>)}</fieldset>
 <label className="block space-y-2">Expires after<select className="ml-3 rounded-md border bg-background p-3" value={days} disabled={busy} onChange={e=>{invalidate();setDays(Number(e.target.value));}}><option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option></select></label>
 <Button className="btn" variant="outline" disabled={busy||!fields.length} onClick={()=>void run(async()=>{
 const result=await request("preview",{ownerRegistrationId:applicant.id,fields});const photos:string[]=[];
 try{for(let imageIndex=0;imageIndex<result.photoCount;imageIndex++){
  const response=await fetch("/api/admin/profile-links",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({action:"previewPhoto",ownerRegistrationId:applicant.id,fields,imageIndex})});
  if(!response.ok)throw new Error("Photo preview unavailable. Try again.");photos.push(URL.createObjectURL(await response.blob()));
 }setPreview({...result,photos});}catch(error){photos.forEach(url=>URL.revokeObjectURL(url));throw error;}
 })}>Preview recipient view</Button>
 {/* eslint-disable-next-line @next/next/no-img-element -- Authenticated preview blobs stay local and bypass the image optimizer. */}
 {preview&&<section aria-label="Recipient preview" className="border-y py-6"><h2 className="mb-4 font-serif text-2xl">Recipient preview</h2><dl className="space-y-4">{Object.entries(preview.profile).map(([key,value])=><div key={key}><dt className="text-sm font-semibold">{labels[key as Field]}</dt><dd className="whitespace-pre-wrap break-words">{Array.isArray(value)?value.join("\n\n"):value||"Not provided or withheld for privacy"}</dd></div>)}</dl>{fields.includes("photos")&&<p className="mt-4">{preview.photoCount} photo(s), visible only with separate external photo consent.</p>}{preview.photos.map((photo,index)=><img key={photo} src={photo} alt={`Recipient photo ${index+1}`} className="mt-4 max-h-96 max-w-full rounded-lg"/>)}<p className="mt-4 text-sm">No contact details, applicant number, age, gender or other profile fields are included. Expires {days} day(s) after generation.</p></section>}
 <fieldset disabled={busy} className="space-y-4"><legend className="mb-3 font-semibold">Current applicant authorization</legend><label className="block space-y-2">Consent record<textarea className="block min-h-24 w-full rounded-md border bg-background p-3" maxLength={1000} value={statement} onChange={e=>setStatement(e.target.value)} placeholder="Record when and how the applicant authorized these fields, duration and external link sharing. Do not enter contact details."/></label><label className="flex items-start gap-3"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-1 h-5 w-5"/>I have current applicant authorization for these selected fields and duration.</label>{fields.includes("photos")&&<label className="flex items-start gap-3"><input type="checkbox" checked={photoConsent} onChange={e=>setPhotoConsent(e.target.checked)} className="mt-1 h-5 w-5"/>The applicant separately authorized photos on this external link. General photo permission alone is not consent.</label>}</fieldset>
 <Button className="btn btn-primary" disabled={busy||!!url||!preview||!consent||statement.trim().length<10||(fields.includes("photos")&&!photoConsent)} onClick={()=>void run(async()=>{const grant=await request("issue",{ownerRegistrationId:applicant.id,fields,days,consentStatement:statement,ownerConsentConfirmed:consent,photoConsentConfirmed:photoConsent});setUrl(grant.url);})}>{busy?"Working…":"Generate link"}</Button>
 {url&&<section className="space-y-3"><label className="block">Generated link<Input readOnly value={url}/></label><Button className="btn btn-primary" onClick={()=>void run(async()=>{await navigator.clipboard.writeText(url);setMessage("Link copied.");})}>Copy link</Button><p className="text-sm">Save this link now; it cannot be recovered after leaving this page.</p></section>}
 </>}
 <LinkRegister key={url}/>
 </main>;
}
