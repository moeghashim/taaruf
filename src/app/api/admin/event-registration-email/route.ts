import { adminRequestError, getAdminSecret } from "@/lib/admin-server";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import { createToken, hashToken } from "@/lib/applicant-session";
import { getConvexClient } from "@/lib/convex";
import { sendEventRegistrationStatusEmail } from "@/lib/email";

type EmailKind = "approved" | "waitlisted" | "confirmation_request" | "cancelled" | "reminder";

async function isAdminAuthenticated(request: NextRequest) {
  const adminToken = request.cookies.get("admin_token")?.value;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const salt = process.env.ADMIN_TOKEN_SALT || "taaruf-admin-salt";

  if (!adminToken || !adminPassword) return false;

  const expectedToken = crypto.createHash("sha256").update(adminPassword + salt).digest("hex");
  return adminToken === expectedToken;
}

function formatDateTime(timestamp: number) {
  return new Date(timestamp).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getAppUrl(request: NextRequest) {
  return process.env.NEXT_PUBLIC_APP_URL
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null)
    || request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  const denied = adminRequestError(request);
  if (denied) return denied;
  try {
    if (!(await isAdminAuthenticated(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    if (!body.eventRegistrationId || !body.kind) {
      return NextResponse.json({ error: "eventRegistrationId and kind are required" }, { status: 400 });
    }

    const convex = getConvexClient();
    const claim = await convex.mutation(api.events.claimEventRegistrationEmailV2, { adminSecret: getAdminSecret(),
      eventRegistrationId: body.eventRegistrationId,
      kind: body.kind as EmailKind,
      force: body.force === true,
      token: crypto.randomUUID(),
    });

    if (!claim.claimed) {
      return NextResponse.json({ success: true, alreadySent: true });
    }

    if (!claim.emailId || !claim.name || !claim.email || !claim.eventTitle || !claim.eventStartsAt || !claim.eventLocation || !claim.kind) {
      return NextResponse.json({ error: "Email claim is missing required data" }, { status: 500 });
    }

    let applicantPortalUrl: string | undefined;
    let payload;
    try {
      if (claim.kind === "confirmation_request" || claim.kind === "reminder") {
        const loginToken = createToken();
        const loginRegistration = await convex.mutation(api.applicantAuth.createLoginToken, {
          email: claim.email,
          adminSecret: getAdminSecret(),
          tokenHash: hashToken(loginToken),
          expiresInMs: 48 * 60 * 60 * 1000,
        });
        if (loginRegistration) {
          applicantPortalUrl = `${getAppUrl(request)}/api/applicant/login/verify?token=${encodeURIComponent(loginToken)}`;
        }
      }

      payload = await convex.mutation(api.events.validateEventRegistrationEmailV2, { adminSecret: getAdminSecret(), emailId: claim.emailId, token: claim.attemptToken });
      if (!payload?.name || !payload.email || !payload.eventTitle || !payload.eventStartsAt || !payload.eventLocation || !payload.kind) {
        throw new Error("Incomplete validated event email payload");
      }
      if (payload.email !== claim.email || payload.kind !== claim.kind) {
        throw new Error("Email recipient or kind changed; create a new claim");
      }
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      await convex.mutation(api.events.recordEventRegistrationEmailFailureV2, { adminSecret: getAdminSecret(), emailId: claim.emailId, token: claim.attemptToken, error });
      return NextResponse.json({ success: false, error }, { status: 409 });
    }

    const result = await sendEventRegistrationStatusEmail({
      name: payload.name,
      email: payload.email,
      eventTitle: payload.eventTitle,
      eventDate: formatDateTime(payload.eventStartsAt),
      eventLocation: payload.eventLocation,
      kind: payload.kind as EmailKind,
      applicantPortalUrl,
    }).catch((cause: unknown) => ({ success: false, error: cause instanceof Error ? cause.message : String(cause), id: undefined }));

    if (!result.success) {
      await convex.mutation(api.events.recordEventRegistrationEmailFailureV2, { adminSecret: getAdminSecret(),
        emailId: claim.emailId, token: claim.attemptToken, uncertain: true,
        error: result.error || "Failed to send event registration email",
      });
      return NextResponse.json({ success: false, error: result.error }, { status: 502 });
    }

    await convex.mutation(api.events.recordEventRegistrationEmailSuccessV2, { adminSecret: getAdminSecret(),
      emailId: claim.emailId, token: claim.attemptToken,
    });

    return NextResponse.json({ success: true, providerId: result.id });
  } catch {
    return NextResponse.json(
      { error: "Unable to complete admin request" },
      { status: 500 }
    );
  }
}
