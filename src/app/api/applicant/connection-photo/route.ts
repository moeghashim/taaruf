import { NextRequest } from "next/server";
import { makeFunctionReference } from "convex/server";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { getApplicantSessionHash } from "@/lib/applicant-session";
import { getConvexClient } from "@/lib/convex";
import { getAdminSecret } from "@/lib/admin-server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie, Origin", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "Referrer-Policy": "no-referrer" };
const failure = (status: number) => new Response(null, { status, headers });
const validId = (value: string | null): value is string => !!value && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const resolvePhoto = makeFunctionReference<"query", { adminSecret: string; sessionHash: string; interestId?: Id<"interests">; matchId?: Id<"matches">; photo: string; reviewTokenHash?: string }, string | null>("connectionPhotos:resolve");

/** Exact deployment origin + storage path, never a user-provided fetch target. */
function storageUrl(value: string): URL {
  const backend = new URL(process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL || "");
  const url = new URL(value);
  if (backend.protocol !== "https:" || url.protocol !== "https:" || url.origin !== backend.origin || url.username || url.password || url.hash || !/^\/api\/storage\/[a-zA-Z0-9_-]+$/.test(url.pathname)) throw new Error("Invalid storage origin");
  return url;
}
const resolveSharedPhoto = makeFunctionReference<"query", { adminSecret: string; shareToken: string; photo: string }, string | null>("profileShares:resolvePhoto");
export async function GET(request: NextRequest) {
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site") return failure(403);
    const p = request.nextUrl.searchParams;
    if ([...p.keys()].some(key => !["interestId", "matchId", "photo", "reviewTokenHash", "shareToken"].includes(key) || p.getAll(key).length !== 1)) return failure(400);
    const interestId = p.get("interestId"), matchId = p.get("matchId"), photo = p.get("photo"), reviewTokenHash = p.get("reviewTokenHash");
    const shareToken = p.get("shareToken");
    const sessionHash = shareToken === null ? await getApplicantSessionHash() : null;
    if (shareToken === null && !sessionHash) return failure(401);
    if ([interestId, matchId, shareToken].filter(value => value !== null).length !== 1 || (shareToken !== null && (!shareToken || shareToken.length > 512 || reviewTokenHash !== null)) || (!photo || !/^[a-f0-9]{64}$/.test(photo)) || (interestId !== null && !validId(interestId)) || (matchId !== null && !validId(matchId)) || (reviewTokenHash !== null && !/^[a-f0-9]{64}$/.test(reviewTokenHash))) return failure(400);
    const args = { adminSecret: getAdminSecret(), sessionHash, photo: photo!, ...(interestId ? { interestId: interestId as Id<"interests"> } : { matchId: matchId as Id<"matches"> }), ...(reviewTokenHash ? {reviewTokenHash} : {}) };
    const client = getConvexClient();
    const resolve = shareToken !== null
      ? () => client.query(resolveSharedPhoto, {adminSecret: getAdminSecret(), shareToken, photo: photo!})
      : () => client.query(resolvePhoto, {...args, sessionHash: sessionHash!});
    const value = await resolve();
    if (!value) return failure(404);
    const upstream = await fetch(storageUrl(value), { cache: "no-store", redirect: "error", credentials: "omit", signal: request.signal });
    if (!upstream.ok) return failure(404);
    const contentType = upstream.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (!contentType || !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/heic", "image/heif"].includes(contentType)) { await upstream.body?.cancel(); return failure(404); }
    // Recheck after storage I/O to narrow the concurrent revoke window. Like any
    // response, bytes already delivered/in-flight cannot be recalled.
    if (!await resolve()) { await upstream.body?.cancel(); return failure(404); }
    return new Response(upstream.body, { status: 200, headers: { ...headers, "Content-Type": contentType } });
  } catch { return failure(404); }
}
