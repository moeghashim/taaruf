import { getAdminSecret } from "@/lib/admin-server";
import { sendCheckoutReceipt } from "@/lib/event-registration-receipt";
import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { api } from "../../../../convex/_generated/api";
import Stripe from "stripe";

function getAppUrl(request: NextRequest) {
  return process.env.NEXT_PUBLIC_APP_URL
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null)
    || request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.text();
    const signature = request.headers.get("stripe-signature");

    if (!signature) {
      return NextResponse.json(
        { error: "Missing stripe-signature header" },
        { status: 400 }
      );
    }

    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      console.error("STRIPE_WEBHOOK_SECRET not configured");
      return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
    }

    let event: Stripe.Event;
    try {
      const stripe = getStripe();
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch {
      // If signature fails, it may be the other webhook payload type (snapshot vs thin).
      // Return 200 to prevent Stripe from retrying endlessly.
      console.error("Webhook signature verification failed");
      return NextResponse.json({ received: true, skipped: "signature_mismatch" });
    }

    // Only process checkout session events
    if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.expired") {
      return NextResponse.json({ received: true });
    }

    const convexUrl = process.env.CONVEX_URL || process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!convexUrl) {
      console.error("Convex URL not configured");
      return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
    }
    const { ConvexHttpClient } = await import("convex/browser");
    const convexClient = new ConvexHttpClient(convexUrl);

    const session = event.data.object as Stripe.Checkout.Session;

    if (event.type === "checkout.session.completed") {
      try {
        await convexClient.mutation(api.registrations.updatePaymentStatus, { adminSecret: getAdminSecret(),
          stripeSessionId: session.id,
          webhookEventId: event.id,
          paymentStatus: "paid",
          amountPaid: typeof session.amount_total === "number" ? session.amount_total : undefined,
        });
      } catch {
        console.error("Failed to update payment status");
        return NextResponse.json({ error: "Failed to update registration" }, { status: 500 });
      }

      const receipt = await sendCheckoutReceipt(convexClient, session.id, getAppUrl(request));
      if (receipt.error) return NextResponse.json({ error: receipt.error }, { status: 500 });
    } else if (event.type === "checkout.session.expired") {
      try {
        await convexClient.mutation(api.registrations.updatePaymentStatus, { adminSecret: getAdminSecret(),
          stripeSessionId: session.id,
          webhookEventId: event.id,
          paymentStatus: "failed",
        });
      } catch {
        console.error("Failed to update expired session");
        // Maintenance and ambiguous transaction failures must be retried by
        // Stripe, not acknowledged as a successfully processed expiration.
        return NextResponse.json({ error: "Failed to update registration" }, { status: 500 });
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    console.error("Webhook handler failed");
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 }
    );
  }
}
