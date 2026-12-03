import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { adminRequestError, getAdminSecret, privateJson } from "@/lib/admin-server";
export async function POST(request: NextRequest) {
  const denied = adminRequestError(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV === "preview" && process.env.PREVIEW_BACKEND_ISOLATED !== "true") return privateJson({ error: "Isolated backend required" }, 503);
  try {
    const body = await request.json();
    const client = new ConvexHttpClient(process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL!);
    if (body.action === "revoke") {
      await client.mutation(api.externalProfileShares.revoke, { adminSecret: getAdminSecret(), id: body.id });
      return privateJson({ success: true });
    }
    if (body.action !== "issue" || body.ownerConsentConfirmed !== true) return privateJson({ error: "Explicit owner authorization required" }, 400);
    const token = crypto.randomBytes(32).toString("hex");
    const result = await client.mutation(api.externalProfileShares.issue, { adminSecret: getAdminSecret(), ownerRegistrationId: body.ownerRegistrationId, ownerConsentConfirmed: true, lifetimeMs: body.lifetimeMs, tokenHash: crypto.createHash("sha256").update(token).digest("hex") });
    return privateJson({ ...result, shareUrl: request.nextUrl.origin + "/external-share/" + token });
  } catch { return privateJson({ error: "Unable to complete external share request" }, 400); }
}
