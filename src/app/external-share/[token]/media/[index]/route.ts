import crypto from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../../convex/_generated/api";
import { getAdminSecret } from "@/lib/admin-server";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'", "X-Content-Type-Options": "nosniff" };
export async function GET(_request: Request, { params }: { params: Promise<{ token: string; index: string }> }) {
  const denied = () => new Response(null, { status: 404, headers });
  const { token, index } = await params;
  if (!/^[a-f0-9]{64}$/.test(token) || !/^(0|[1-9][0-9]{0,3})$/.test(index) || (process.env.VERCEL_ENV === "preview" && process.env.PREVIEW_BACKEND_ISOLATED !== "true")) return denied();
  try {
    const backend = process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL!;
    const client = new ConvexHttpClient(backend);
    const args = { adminSecret: getAdminSecret(), tokenHash: crypto.createHash("sha256").update(token).digest("hex"), imageIndex: Number(index) };
    // Mutation transport deliberately avoids cached query results and frozen query clocks.
    const media = await client.mutation(api.externalProfileShares.read, args);
    if (!media || !("mediaUrl" in media) || !media.mediaUrl || Date.now() >= media.expiresAt) return denied();
    const url = new URL(media.mediaUrl);
    if (url.origin !== new URL(backend).origin || !url.pathname.startsWith("/api/storage/")) return denied();
    const image = await fetch(url, { cache: "no-store", redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) });
    const type = image.headers.get("content-type")?.split(";")[0];
    if (!image.ok || !type || !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(type)) return denied();
    const bytes = await image.arrayBuffer();
    // Reauthorize after fetching bytes: expiry/revocation during IO also fails closed.
    const current = await client.mutation(api.externalProfileShares.read, args);
    if (!current || !("mediaUrl" in current) || current.mediaUrl !== media.mediaUrl || Date.now() >= current.expiresAt) return denied();
    return new Response(bytes, { headers: { ...headers, "Content-Type": type } });
  } catch { return denied(); }
}
