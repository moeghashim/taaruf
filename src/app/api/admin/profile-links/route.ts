import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { adminRequestError, getAdminSecret, privateJson } from "@/lib/admin-server";
export async function POST(request: NextRequest) {
 const denied=adminRequestError(request); if(denied)return denied;
 if(process.env.VERCEL_ENV==="preview"&&process.env.PREVIEW_BACKEND_ISOLATED!=="true")return privateJson({error:"Isolated preview backend required"},503);
 try {
  const {action,...args}=await request.json();
  const client=new ConvexHttpClient(process.env.CONVEX_URL||process.env.NEXT_PUBLIC_CONVEX_URL!);
  const auth={...args,adminSecret:getAdminSecret()};
  if(action==="search")return privateJson(await client.mutation(api.profileLinksV2.search,auth));
  if(action==="preview")return privateJson(await client.mutation(api.profileLinksV2.preview,auth));
  if(action==="list")return privateJson(await client.mutation(api.profileLinksV2.list,auth));
  if(action==="revoke")return privateJson(await client.mutation(api.profileLinksV2.revoke,auth));
  if(action==="issue"){
   const token=crypto.randomBytes(32).toString("hex");
   const grant=await client.mutation(api.profileLinksV2.issue,{...auth,tokenHash:crypto.createHash("sha256").update(token).digest("hex")});
   return privateJson({...grant,url:new URL("/profile-link/"+token,request.nextUrl.origin).href});
  }
  return privateJson({error:"Unknown action"},400);
 }catch{return privateJson({error:"Unable to complete request. Check applicant availability, selected fields and current consent, then try again."},400);}
}
