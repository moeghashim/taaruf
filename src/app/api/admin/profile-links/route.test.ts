// @vitest-environment node
import crypto from "node:crypto";
import sharp from "sharp";
import {NextRequest} from "next/server";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {gpsJpeg} from "@/lib/profile-link-image.fixture";
const mutation=vi.fn();
vi.mock("convex/browser",()=>({ConvexHttpClient:class{mutation=mutation;}}));
import {POST} from "./route";
const mediaUrl="https://synthetic.convex.cloud/api/storage/synthetic";
const body={ownerRegistrationId:"synthetic",fields:["photos"],imageIndex:0};
function post(action:string,args:object=body,authenticated=true,origin="https://example.invalid"){
 const token=crypto.createHash("sha256").update("synthetictaaruf-admin-salt").digest("hex");
 return POST(new NextRequest("https://example.invalid/api/admin/profile-links",{method:"POST",headers:{origin,"Content-Type":"application/json",...(authenticated?{cookie:`admin_token=${token}`}:{})},body:JSON.stringify({action,...args})}));
}
beforeEach(()=>{vi.stubEnv("ADMIN_PASSWORD","synthetic");vi.stubEnv("ATTENDANCE_ADMIN_SECRET","synthetic");vi.stubEnv("ADMIN_TOKEN_SALT","taaruf-admin-salt");vi.stubEnv("CONVEX_URL","https://synthetic.convex.cloud");vi.stubEnv("VERCEL_ENV","development");});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();mutation.mockReset();});
test("photo preview authenticates session and origin without backend access",async()=>{
 for(const action of ["preview","previewPhoto","list","revoke"]){expect((await post(action,body,false)).status).toBe(401);expect((await post(action,body,true,"https://foreign.invalid")).status).toBe(403);}
 expect(mutation).not.toHaveBeenCalled();
});
test("photo preview returns sanitized image bytes, never a bearer or storage URL",async()=>{
 mutation.mockResolvedValue({mediaUrl});vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(new Uint8Array(await gpsJpeg()),{headers:{"content-type":"image/jpeg"}})));
 const response=await post("previewPhoto");expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toContain("no-store");expect(response.headers.get("location")).toBeNull();
 const output=await sharp(Buffer.from(await response.arrayBuffer())).metadata();expect(output).toMatchObject({width:3,height:2,format:"png"});expect(output.exif).toBeUndefined();
 expect(mutation).toHaveBeenCalledTimes(2);
});
test("ordinary preview cannot return media URLs through an injected imageIndex",async()=>{
 mutation.mockResolvedValue({profile:{},photoCount:1});const response=await post("preview");expect(await response.json()).toEqual({profile:{},photoCount:1});expect(mutation.mock.calls[0][1]).not.toHaveProperty("imageIndex");
});
test("photo preview fails closed when photo permission changes during IO",async()=>{
 mutation.mockResolvedValueOnce({mediaUrl}).mockResolvedValueOnce(null);vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(new Uint8Array(await gpsJpeg()),{headers:{"content-type":"image/jpeg"}})));
 expect((await post("previewPhoto")).status).toBe(404);
});
