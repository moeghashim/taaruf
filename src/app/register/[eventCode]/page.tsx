import type { Metadata } from "next";
import Link from "next/link";
import { getApplicantSessionHash } from "@/lib/applicant-session";
import { notFound } from "next/navigation";
import { api } from "../../../../convex/_generated/api";
import { LogoMark } from "@/components/admin/primitives/logo-mark";
import { RegistrationForm } from "@/components/registration-form";
import { getConvexClient } from "@/lib/convex";

export const dynamic = "force-dynamic";
export const revalidate = 0;
// Keep event details out of crawler metadata and social previews.
export const metadata: Metadata = { robots: { index: false, follow: false } };

type PageProps = {
  params: Promise<{ eventCode: string }>;
};

async function getEvent(eventCode: string) {
  try {
    const sessionHash = await getApplicantSessionHash();
    return await getConvexClient().mutation(api.events.getPublicByCodeFresh, { eventCode, ...(sessionHash ? { sessionHash } : {}) });
  } catch {
    console.error("Failed to load registration event");
    return null;
  }
}

function stripEventCodePrefix(title: string, eventCode: string) {
  const code = eventCode.trim();
  if (!code) return title.trim();
  const trimmed = title.trim();
  if (trimmed.toLowerCase().startsWith(code.toLowerCase())) {
    return trimmed.slice(code.length).replace(/^[\s\-–—:·]+/, "").trim() || trimmed;
  }
  return trimmed;
}

export default async function EventRegisterPage({ params }: PageProps) {
  const { eventCode } = await params;
  const event = await getEvent(decodeURIComponent(eventCode));
  if (!event) notFound();

  const displayTitle = stripEventCodePrefix(event.title, event.eventCode);
  // Explicit projection: never serialize backend authorization fields to a client.
  const displayEvent = { eventCode: event.eventCode, title: displayTitle,
    location: event.location, startsAt: event.startsAt, endsAt: event.endsAt };

  return (
    <main data-admin className="min-h-screen">
      <div className="applicant-register">
        <header className="applicant-register-head">
          <div className="brand compact applicant-register-brand">
            <LogoMark />
            <div>
              <div className="brand-name">Taaruf</div>
              <div className="brand-tag">Event registration</div>
            </div>
            <Link className="btn btn-primary applicant-register-signin" href="/login">
              Sign in
            </Link>
          </div>
          <div className="page-head">
            <div>
              <h1>
                Register for <em>{displayTitle}</em>
              </h1>
              <p>Submit your profile once. Your application will be attached to this event automatically.</p>
              <p className="applicant-register-existing">
                Already registered?{" "}
                <Link href="/login">Sign in to your applicant portal</Link>.
              </p>
            </div>
          </div>
        </header>

        <section className="panel applicant-register-intro">
          <p>
            Finding the right spouse has become one of the biggest challenges for young Muslims today. With busy schedules, limited opportunities, and a culture that often complicates the path to marriage, many are searching without the right environment to do so.
          </p>
          <p>
            1Plus1 is an internal matching program designed to create intentional, dignified, faith-centered spaces where meaningful connections can grow. Our team carefully reviews each profile, supports thoughtful introductions, and helps participants explore values, character, and compatibility in a natural and purposeful way.
          </p>
          <p>
            The $10 registration fee covers the cost of a background check conducted by the 1Plus1 team to ensure the safety and integrity of all participants.
          </p>
          <p className="mute">
            By registering, you consent to be added to our internal matching program{" "}
            <a href="https://1plus1match.com" target="_blank" rel="noopener noreferrer">
              1plus1match.com
            </a>{" "}
            where we track potential matches.
          </p>
        </section>

        {event.visibility === "selected" ? (
          <section className="panel">
            <p>This event is available through your existing applicant account.</p>
            <Link href="/me#events" className="btn btn-primary">Register in your applicant portal</Link>
          </section>
        ) : <RegistrationForm event={displayEvent} />}
      </div>
    </main>
  );
}
