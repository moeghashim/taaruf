// @vitest-environment node
import {afterEach,beforeEach,expect,test,vi} from "vitest";
const mutation=vi.fn();
vi.mock("convex/browser",()=>({ConvexHttpClient:class{mutation=mutation;}}));
import sharp from "sharp";
import {gpsJpeg} from "@/lib/profile-link-image.fixture";
import {GET} from "./route";
const media={expiresAt:1800604800000,mediaUrl:"https://synthetic.convex.cloud/api/storage/synthetic",imageIndex:0};
const get=(token="b".repeat(64),index="0")=>GET(new Request("https://example.invalid"),{params:Promise.resolve({token,index})});
beforeEach(()=>{vi.stubEnv("ATTENDANCE_ADMIN_SECRET","synthetic");vi.stubEnv("CONVEX_URL","https://synthetic.convex.cloud");vi.stubEnv("VERCEL_ENV","development");vi.spyOn(Date,"now").mockReturnValue(1800000000000);});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();mutation.mockReset();});
test("proxy returns bytes, not storage URL, redirects, or upstream cache headers",async()=>{
 mutation.mockResolvedValue(media);const fetcher=vi.fn().mockResolvedValue(new Response(new Uint8Array(await gpsJpeg()),{headers:{"content-type":"image/jpeg","cache-control":"public","location":media.mediaUrl,"etag":"private"}}));vi.stubGlobal("fetch",fetcher);
 const r=await get();expect(r.status).toBe(200);const bytes=Buffer.from(await r.arrayBuffer());const metadata=await sharp(bytes).metadata();expect(metadata).toMatchObject({format:"png",width:3,height:2});expect(metadata.exif).toBeUndefined();expect(metadata.xmp).toBeUndefined();expect(metadata.icc).toBeUndefined();expect(r.headers.get("cache-control")).toContain("no-store");expect(r.headers.get("location")).toBeNull();expect(r.headers.get("etag")).toBeNull();expect(r.headers.get("referrer-policy")).toBe("no-referrer");expect(JSON.stringify([...r.headers])).not.toContain("storage");expect(mutation).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[0][1]).toMatchObject({cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
});
test("invalid credentials, unisolated preview and arbitrary image indices fail closed",async()=>{
 for(const [token,index] of [["invalid","0"],["b".repeat(64),"../x"],["b".repeat(64),"-1"]])expect((await get(token,index)).status).toBe(404);
 vi.stubEnv("VERCEL_ENV","preview");expect((await get()).status).toBe(404);expect(mutation).not.toHaveBeenCalled();
});
test("unauthorized, expired and foreign storage responses never fetch bytes",async()=>{
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 for(const result of [null,{...media,expiresAt:1800000000000},{...media,mediaUrl:"https://evil.invalid/api/storage/x"}]){mutation.mockResolvedValue(result);const r=await get();expect(r.status).toBe(404);expect(r.headers.get("cache-control")).toContain("no-store");}
 expect(fetcher).not.toHaveBeenCalled();
});
test("revocation or exact expiry during image IO prevents bytes being returned",async()=>{
 for(const current of [null,{...media,expiresAt:1800000000000}]){mutation.mockResolvedValueOnce(media).mockResolvedValueOnce(current);vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(new Uint8Array(await gpsJpeg()),{headers:{"content-type":"image/jpeg"}})));const r=await get();expect(r.status).toBe(404);expect(await r.text()).toBe("");}
});
test("active image formats and fetch redirects/errors are denied",async()=>{
 mutation.mockResolvedValue(media);vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response("<svg/>",{headers:{"content-type":"image/svg+xml"}})));expect((await get()).status).toBe(404);
 vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("redirect")));expect((await get()).status).toBe(404);
});

test("synthetic JPEG fixture contains real GPS EXIF before V2 delivery",async()=>{
 const original=await gpsJpeg();const metadata=await sharp(original).metadata();expect(metadata.exif).toBeDefined();
 const tiff=metadata.exif!.subarray(6);const gps=tiff.readUInt32LE(18);expect(tiff.readUInt16LE(gps)).toBe(4);expect(tiff.readUInt16LE(gps+14)).toBe(2);expect(tiff.readUInt32LE(80)).toBe(51);expect(tiff.readUInt32LE(88)).toBe(30);
});
