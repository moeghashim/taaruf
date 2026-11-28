import crypto from "crypto";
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
    ? password : null;
}

export async function GET(request: NextRequest) {
  const adminSecret = authorizedSecret(request);
  if (!adminSecret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const ids = await getConvexClient().query(api.registrations.getNonResponsiveLabels, { adminSecret });
    return NextResponse.json({ ids }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to load admin labels. Please retry." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const adminSecret = authorizedSecret(request);
  if (!adminSecret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { id, nonResponsive } = await request.json();
    if (typeof id !== "string" || typeof nonResponsive !== "boolean") {
      return NextResponse.json({ error: "Invalid label request" }, { status: 400 });
    }
    await getConvexClient().mutation(api.registrations.setNonResponsiveLabel, {
      adminSecret, id: id as Id<"registrations">, nonResponsive,
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Unable to save label. Please retry." }, { status: 400 });
  }
}
