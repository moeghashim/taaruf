import { privateJson } from "@/lib/admin-server";
import { isApplicantUnauthorized } from "@/lib/applicant-auth-error";
import { NextRequest } from "next/server";
import { api } from "../../../../../convex/_generated/api";
import { getApplicantSessionHash } from "@/lib/applicant-session";
import { getConvexClient } from "@/lib/convex";
import { sendEventReceipt } from "@/lib/event-registration-receipt";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sessionHash = await getApplicantSessionHash();
    if (!sessionHash) {
      return privateJson({ error: "Unauthorized" }, 401);
    }
    const convex = getConvexClient();
    const events = await convex.mutation(api.events.getApplicantEventsFresh, { sessionHash });
    return privateJson(events, 200);
  } catch (error) {
    return privateJson(
      { error: "Unable to complete request" },
      isApplicantUnauthorized(error) ? 401 : 500
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const sessionHash = await getApplicantSessionHash();
    if (!sessionHash) {
      return privateJson({ error: "Unauthorized" }, 401);
    }
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some(key => !["action", "eventId", "eventRegistrationId"].includes(key))) {
      return privateJson({ error: "Invalid request" }, 400);
    }
    const convex = getConvexClient();
    if (body.action === "withdraw") {
      if (typeof body.eventRegistrationId !== "string" || !body.eventRegistrationId) {
        return privateJson({ error: "eventRegistrationId is required" }, 400);
      }
      const eventRegistrationId = await convex.mutation(api.events.withdrawParticipation, {
        sessionHash, eventRegistrationId: body.eventRegistrationId,
      });
      return privateJson({ success: true, result: { eventRegistrationId } });
    }
    if (body.action === "confirm") {
      if (!body.eventRegistrationId) {
        return privateJson({ error: "eventRegistrationId is required" }, 400);
      }
      const eventRegistrationId = await convex.mutation(api.events.confirmParticipation, {
        sessionHash,
        eventRegistrationId: body.eventRegistrationId,
      });
      return privateJson({ success: true, result: { eventRegistrationId } });
    }

    if (body.action !== "register" || !body.eventId) {
      return privateJson({ error: "eventId is required" }, 400);
    }

    const result = await convex.mutation(api.events.registerForEvent, {
      sessionHash,
      eventId: body.eventId,
    });
    const notification = await sendEventReceipt(convex, result.eventRegistrationId);
    return privateJson({ success: true, result, notification });
  } catch (error) {
    return privateJson(
      { error: "Unable to complete request" },
      isApplicantUnauthorized(error) ? 401 : 500
    );
  }
}
