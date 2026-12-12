import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
const {query,mutation}=vi.hoisted(()=>({query:vi.fn(),mutation:vi.fn()}));
vi.mock("convex/browser",()=>({ConvexHttpClient:class {query=query;mutation=mutation;}}));
import {GET} from "./route";
beforeEach(()=>{vi.stubEnv("CONVEX_URL","https://synthetic.invalid");query.mockReset();mutation.mockReset();});
test("share uses only atomically authorized URLs, no second storage lookup after revocation",async()=>{
 query.mockResolvedValueOnce({includeImages:true,status:"shared",owner:{age:30,imageStorageIds:["synthetic-id"]},recipient:{name:"Synthetic"},images:[{storageId:"synthetic-id",url:"/api/applicant/connection-photo?shareToken=test&photo=opaque"}]});
 // Simulate revocation committed after the authorized query. The route may finish
 // its in-flight authorized response, but must not mint URLs in another snapshot.
 mutation.mockRejectedValue(new Error("revoked"));
 const response=await GET(new NextRequest("https://app.invalid/api/share/test"),{params:Promise.resolve({token:"test"})});
 expect(response.status).toBe(200);expect(query).toHaveBeenCalledTimes(1);
 expect((await response.json()).share.owner.imageUrls).toEqual(["/api/applicant/connection-photo?shareToken=test&photo=opaque"]);
});
test("revoked share returns no profile or photo",async()=>{
 query.mockResolvedValue(null);
 const response=await GET(new NextRequest("https://app.invalid/api/share/test"),{params:Promise.resolve({token:"test"})});
 expect(response.status).toBe(404);expect(mutation).not.toHaveBeenCalled();expect(query).toHaveBeenCalledTimes(1);
});

test("successful, denied and failed refreshes all forbid cached share content",async()=>{
 for(const mode of ["success","denied","failed"]){
  if(mode==="failed")query.mockRejectedValueOnce(new Error("unavailable"));
  else query.mockResolvedValueOnce(mode==="denied"?null:{includeImages:false,status:"shared",owner:{age:30},recipient:{name:"Synthetic"},images:[]});
  const response=await GET(new NextRequest("https://app.invalid/api/share/test"),{params:Promise.resolve({token:"test"})});
  expect(response.status).toBe(mode==="success"?200:mode==="denied"?404:500);
  expect(response.headers.get("cache-control")).toContain("no-store");
  if(mode!=="success")expect(await response.json()).not.toHaveProperty("share");
 }
});

test("share serialization strips all raw photo identifiers",async()=>{
 query.mockResolvedValueOnce({includeImages:true,status:"shared",owner:{age:30,imageStorageIds:["private-storage-id"]},recipient:{name:"Synthetic"},images:[{storageId:"private-storage-id",url:"/api/applicant/connection-photo?shareToken=test&photo=opaque"}]});
 const response=await GET(new NextRequest("https://app.invalid/api/share/test"),{params:Promise.resolve({token:"test"})});
 const data=await response.json();expect(response.status).toBe(200);
 expect(data.share.owner.imageUrls).toHaveLength(1);expect(JSON.stringify(data)).not.toContain("private-storage-id");
 expect(data.share.owner).not.toHaveProperty("images");expect(data.share.owner).not.toHaveProperty("imageStorageIds");
});
