import crypto from "crypto";
import { adminRequestError, getAdminSecret } from "@/lib/admin-server";
import { NextRequest, NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { getConvexClient } from "../../../../lib/convex";

function authorizedSecret(request: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  const token = request.cookies.get("admin_token")?.value;
  if (!password || !token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const expected = crypto.createHash("sha256")
    .update(password + (process.env.ADMIN_TOKEN_SALT || "taaruf-admin-salt")).digest("hex");
  return token.length === expected.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    ? true : null;
}

export async function GET(request: NextRequest) {
  const authorized = authorizedSecret(request);
  if (!authorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const ids = await getConvexClient().query(api.registrations.getPendingInformationLabels, { adminSecret: getAdminSecret() });
    return NextResponse.json({ ids }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load admin labels. Please retry." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const authorized = authorizedSecret(request);
  if (!authorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = adminRequestError(request);
  if (denied) return denied;
  try {
    const { id, pendingMoreInformation } = await request.json();
    if (typeof id !== "string" || typeof pendingMoreInformation !== "boolean") {
      return NextResponse.json({ error: "Invalid label request" }, { status: 400 });
    }
    await getConvexClient().mutation(api.registrations.setPendingInformationLabel, {
      adminSecret: getAdminSecret(), id: id as Id<"registrations">, pendingMoreInformation,
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Unable to save label. Please retry." }, { status: 400 });
  }
}
