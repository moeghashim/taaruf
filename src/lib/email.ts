import { Resend } from "resend";

let _resend: Resend | null = null;

function getResend(): Resend {
  if (!_resend) {
    _resend = new Resend(process.env.RESEND_API_KEY!);
  }
  return _resend;
}

const defaultFrom = "1Plus1 Match <contact@1plus1match.com>";

export async function sendConfirmationEmail({
  name,
  email,
  profileUrl,
  idempotencyKey,
}: {
  name: string;
  email: string;
  profileUrl: string;
  idempotencyKey?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "Welcome to 1Plus1 — please update your profile",
      text: `Assalamu Alaikum ${name},\n\nWelcome to the 1Plus1 matching program. Your registration has been received and your payment processed.\n\nThe next step is to complete your profile so our team can review it and begin supporting introductions for you.\n\nComplete your profile: ${profileUrl}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>

          <p style="line-height: 1.6;">
            Welcome to the <strong>1Plus1 matching program</strong>. Your registration has been received and your payment processed.
          </p>

          <p style="line-height: 1.6;">
            The next step is to complete your profile so our team can review it and begin supporting introductions for you.
          </p>

          <p style="margin: 24px 0;">
            <a href="${profileUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              Complete Your Profile
            </a>
          </p>

          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>

          <p style="color: #6b7280; line-height: 1.6; font-size: 14px; margin-top: 24px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${profileUrl}</span>
          </p>

          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
          <p style="color: #9ca3af; font-size: 12px;">
            This email was sent to ${email} because you registered for the 1Plus1 matching program.
          </p>
        </div>
      `,
    }, idempotencyKey ? { idempotencyKey } : undefined);

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send welcome email:", message);
    return { success: false, error: message };
  }
}

export async function sendProfileCompletionEmail({
  name,
  email,
  profileUrl,
}: {
  name: string;
  email: string;
  profileUrl: string;
  idempotencyKey?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "Please Complete Your 1 Plus 1 Profile",
      text: `Assalamu Alaikum ${name},\n\nWe hope you are doing well.\n\nWe’re reaching out with a quick reminder to complete your 1 Plus 1 profile update if you have not already done so. At this stage, we are not able to move forward with introductions, match follow-up, or interest review until your profile has been fully updated.\n\nCompleting your profile helps us review compatibility more accurately, follow up on interests more effectively, and support introductions in a more thoughtful and organized way.\n\nPlease complete your profile as soon as possible so we can continue moving your profile forward.\n\nComplete your profile: ${profileUrl}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">
            We hope you are doing well.
          </p>
          <p style="line-height: 1.6;">
            We’re reaching out with a quick reminder to complete your 1 Plus 1 profile update if you have not already done so. At this stage, we are not able to move forward with introductions, match follow-up, or interest review until your profile has been fully updated.
          </p>
          <p style="line-height: 1.6;">
            Completing your profile helps us review compatibility more accurately, follow up on interests more effectively, and support introductions in a more thoughtful and organized way.
          </p>
          <p style="margin: 24px 0;">
            <a href="${profileUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              Complete Your Profile
            </a>
          </p>
          <p style="line-height: 1.6;">
            Please complete your profile as soon as possible so we can continue moving your profile forward.
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
          <p style="color: #6b7280; line-height: 1.6; font-size: 14px; margin-top: 24px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${profileUrl}</span>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send profile completion email:", message);
    return { success: false, error: message };
  }
}

export async function sendApplicantMagicLoginEmail({
  name,
  email,
  loginUrl,
}: {
  name: string;
  email: string;
  loginUrl: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "Your 1 Plus 1 applicant portal link",
      text: `Assalamu Alaikum ${name},\n\nUse the secure link below to access your 1 Plus 1 applicant portal. This link is time-limited and should not be shared.\n\nOpen your portal: ${loginUrl}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">
            Use the secure link below to access your 1 Plus 1 applicant portal. This link is time-limited and should not be shared.
          </p>
          <p style="margin: 24px 0;">
            <a href="${loginUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              Open Applicant Portal
            </a>
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
          <p style="color: #6b7280; line-height: 1.6; font-size: 14px; margin-top: 24px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${loginUrl}</span>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send applicant login email:", message);
    return { success: false, error: message };
  }
}

export async function sendEventRegistrationReceivedEmail({
  name, email, eventTitle, registrationStatus, eventRegistrationId, idempotencyKey, referenceOnly = false, eventReference,
}: {
  name: string;
  email: string;
  eventTitle?: string;
  referenceOnly?: boolean;
  eventReference?: string;
  registrationStatus: "pending" | "waitlisted" | "approved" | "rejected" | "withdrawn";
  eventRegistrationId: string;
  idempotencyKey?: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  // A receipt is never an approval notification, even on a delayed retry.
  if (registrationStatus !== "pending" && registrationStatus !== "waitlisted") {
    return { success: true };
  }
  if (referenceOnly ? !eventReference?.trim() : !eventTitle?.trim()) {
    return { success: false, error: "Missing receipt display reference" };
  }
  // Explicit allowlist: no links, logistics or stale title in reference-only mode.
  const eventLabel = referenceOnly ? `reference ${eventReference}` : eventTitle;
  const waitlisted = registrationStatus === "waitlisted";
  const statusLine = waitlisted
    ? "You are currently on the waitlist for this event. A spot is not reserved. We will follow up if a spot becomes available."
    : "Your event registration is pending admin approval. Your attendance is not yet approved. We will notify you when there is an update.";
  const text = `Assalamu Alaikum ${name},\n\nWe received your registration for ${eventLabel}.\n\n${statusLine}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`;
  try {
    const result = await getResend().emails.send({
      from: defaultFrom,
      to: email,
      subject: waitlisted ? `Event waitlist registration received: ${eventLabel}` : `Event registration received — pending approval: ${eventLabel}`,
      text,
      html: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">' + text.split("\n\n").map(paragraph => '<p>' + paragraph.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!).replace(/\n/g, "<br />") + '</p>').join("") + '</div>',
    }, { idempotencyKey: idempotencyKey ?? `event-registration-received/${eventRegistrationId}` });
    if (result.error) return { success: false, error: result.error.message };
    return { success: true, id: result.data?.id };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function sendEventRegistrationStatusEmail({
  name,
  email,
  eventTitle,
  eventDate,
  eventLocation,
  kind,
  applicantPortalUrl,
}: {
  name: string;
  email: string;
  eventTitle: string;
  eventDate: string;
  eventLocation: string;
  kind: "approved" | "waitlisted" | "confirmation_request" | "cancelled" | "reminder";
  applicantPortalUrl?: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const copy = {
    approved: {
      subject: `You’re approved for ${eventTitle} — we look forward to seeing you!`,
      body: `Your attendance has been approved for ${eventTitle}.`,
    },
    waitlisted: {
      subject: `Waitlist update: ${eventTitle}`,
      body: `You are currently waitlisted for ${eventTitle}. We will follow up if a spot becomes available.`,
    },
    confirmation_request: {
      subject: `Please confirm: ${eventTitle}`,
      body: `A spot is available for ${eventTitle}. Please confirm your spot within the next 24 hours.`,
    },
    cancelled: {
      subject: `Event registration cancelled: ${eventTitle}`,
      body: `Your registration for ${eventTitle} has been cancelled because we did not receive your confirmation in time. If you would still like to attend, please confirm again within the next 24 hours.`,
    },
    reminder: {
      subject: `Reminder: ${eventTitle}`,
      body: `This is a reminder for ${eventTitle}.`,
    },
  }[kind];
  const portalAction =
    kind === "reminder"
      ? "Confirm your registration"
      : kind === "confirmation_request"
        ? "Confirm your spot"
        : kind === "cancelled"
          ? "Confirm your registration"
        : "Open your profile";
  const portalText = applicantPortalUrl
    ? `\n\n${portalAction}: ${applicantPortalUrl}`
    : "";
  const portalHtml = applicantPortalUrl
    ? `
          <p style="margin: 24px 0;">
            <a href="${applicantPortalUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              ${portalAction}
            </a>
          </p>
          <p style="color: #6b7280; line-height: 1.6; font-size: 14px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${applicantPortalUrl}</span>
          </p>`
    : "";

  // Approval copy is intentionally isolated from all other status templates.
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
  const profileUrl = applicantPortalUrl?.trim();
  const approvedText = `Assalamu Alaikum ${name},

We’re happy to let you know that your registration for ${eventTitle} has been approved! We’re looking forward to welcoming you and spending a meaningful time together, insha’Allah.

Event: ${eventTitle}
When: ${eventDate}
Location: ${eventLocation}

We’ll send a separate email with more details about the check-in process before the event, so please keep an eye on your inbox.

In the meantime, please take a moment to review your profile and make sure your information is complete and up to date${profileUrl ? `:
Open your profile: ${profileUrl}` : "."}

We’d also love for you to join our 1 Plus 1 Announcements WhatsApp community for updates and upcoming events:
https://chat.whatsapp.com/BBlrH8mAJtd4nyeTviHMiX

Have any questions? Reach out to us at 1plus1@plus1htx.org—we’re happy to help!

We look forward to seeing you soon, insha’Allah.

Warmly,
Bader & Danielle
1 Plus 1 Leads`;
  const approvedHtml = '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">' +
    approvedText.split("\n\n").map((paragraph) => {
      let html = escapeHtml(paragraph).replace(/\n/g, "<br />");
      if (profileUrl && paragraph.endsWith(`Open your profile: ${profileUrl}`)) {
        html = html.replace(`Open your profile: ${escapeHtml(profileUrl)}`, `<a href="${escapeHtml(profileUrl)}">Open your profile</a>`);
      }
      html = html.replace("https://chat.whatsapp.com/BBlrH8mAJtd4nyeTviHMiX", '<a href="https://chat.whatsapp.com/BBlrH8mAJtd4nyeTviHMiX">https://chat.whatsapp.com/BBlrH8mAJtd4nyeTviHMiX</a>');
      html = html.replace("1plus1@plus1htx.org", '<a href="mailto:1plus1@plus1htx.org">1plus1@plus1htx.org</a>');
      return `<p style="line-height: 1.6;">${html}</p>`;
    }).join("") + "</div>";

  try {
    const resend = getResend();
    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: copy.subject,
      text: kind === "approved" ? approvedText : `Assalamu Alaikum ${name},\n\n${copy.body}\n\nEvent: ${eventTitle}\nWhen: ${eventDate}\nLocation: ${eventLocation}${portalText}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: kind === "approved" ? approvedHtml : `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">${copy.body}</p>
          <p style="line-height: 1.6;">
            <strong>Event:</strong> ${eventTitle}<br />
            <strong>When:</strong> ${eventDate}<br />
            <strong>Location:</strong> ${eventLocation}
          </p>
${portalHtml}
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
        </div>
      `,
    });

    if (result.error) return { success: false, error: result.error.message };
    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send event registration status email:", message);
    return { success: false, error: message };
  }
}

export async function sendInboundInterestReceivedEmail({
  name,
  email,
  applicantPortalUrl,
}: {
  name: string;
  email: string;
  applicantPortalUrl: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "New interest received in 1 Plus 1",
      text: `Assalamu Alaikum ${name},\n\nYou have received a new interest in your 1 Plus 1 applicant portal.\n\nPlease log in to review it and choose whether you want to accept, decline, or keep it open.\n\nReview interest: ${applicantPortalUrl}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">
            You have received a new interest in your 1 Plus 1 applicant portal.
          </p>
          <p style="line-height: 1.6;">
            Please log in to review it and choose whether you want to accept, decline, or keep it open.
          </p>
          <p style="margin: 24px 0;">
            <a href="${applicantPortalUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              Review Interest
            </a>
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
          <p style="color: #6b7280; line-height: 1.6; font-size: 14px; margin-top: 24px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${applicantPortalUrl}</span>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send inbound interest email:", message);
    return { success: false, error: message };
  }
}

export async function sendMatchNotificationEmail({
  name,
  email,
}: {
  name: string;
  email: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "A 1 Plus 1 Match Update for You",
      text: `Assalamu Alaikum ${name},\n\nWe wanted to let you know that the 1 Plus 1 team has identified a potential match for you.\n\nWe are reviewing the next steps internally and will reach out again when there is something specific for you to review or respond to.\n\nAt this stage, no action is needed from you.\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">
            We wanted to let you know that the 1 Plus 1 team has identified a potential match for you.
          </p>
          <p style="line-height: 1.6;">
            We are reviewing the next steps internally and will reach out again when there is something specific for you to review or respond to.
          </p>
          <p style="line-height: 1.6;">
            At this stage, no action is needed from you.
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send match notification email:", message);
    return { success: false, error: message };
  }
}

export async function sendFinalApprovalRequestedEmail({
  name,
  email,
  applicantPortalUrl,
}: {
  name: string;
  email: string;
  applicantPortalUrl: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "Final approval requested for your 1 Plus 1 match",
      text: `Assalamu Alaikum ${name},\n\nThis connection is awaiting your review.\n\nPlease log in to review the bio and choose whether you want to give final approval.\n\nReview final approval: ${applicantPortalUrl}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">
            This connection is awaiting your review.
          </p>
          <p style="line-height: 1.6;">
            Please log in to review the bio and choose whether you want to give final approval.
          </p>
          <p style="margin: 24px 0;">
            <a href="${applicantPortalUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              Review Final Approval
            </a>
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
          <p style="color: #6b7280; line-height: 1.6; font-size: 14px; margin-top: 24px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${applicantPortalUrl}</span>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send final approval requested email:", message);
    return { success: false, error: message };
  }
}

export async function sendContactSharedEmail({
  name,
  email,
  applicantPortalUrl,
}: {
  name: string;
  email: string;
  applicantPortalUrl: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: email,
      subject: "Contact information is available for your 1 Plus 1 match",
      text: `Assalamu Alaikum ${name},\n\nContact information is now available in your 1 Plus 1 applicant portal.\n\nOpen your portal: ${applicantPortalUrl}\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${name},</h2>
          <p style="line-height: 1.6;">
            Contact information is now available in your 1 Plus 1 applicant portal.
          </p>
          <p style="margin: 24px 0;">
            <a href="${applicantPortalUrl}" style="display: inline-block; background: #0f766e; color: white; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">
              Open Applicant Portal
            </a>
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
          <p style="color: #6b7280; line-height: 1.6; font-size: 14px; margin-top: 24px;">
            If the button above does not work, copy and paste this link into your browser:<br />
            <span style="word-break: break-all;">${applicantPortalUrl}</span>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send contact shared email:", message);
    return { success: false, error: message };
  }
}

export async function sendInterestClosedEmail({
  requesterEmail,
  requesterName,
  targetNumber,
}: {
  requesterEmail: string;
  requesterName: string;
  targetNumber: number | null;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const targetLabel = targetNumber ? `#${targetNumber}` : "that profile";

  try {
    const resend = getResend();

    const result = await resend.emails.send({
      from: defaultFrom,
      to: requesterEmail,
      subject: "A 1 Plus 1 Interest Update",
      text: `Assalamu Alaikum ${requesterName},\n\nYour interest in ${targetLabel} has been closed. You may now express interest in someone else.\n\nWarmly,\nBader & Danielle\n1 Plus 1 Leads`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #374151;">
          <h2 style="color: #1f2937;">Assalamu Alaikum ${requesterName},</h2>
          <p style="line-height: 1.6;">
            Your interest in ${targetLabel} has been closed. You may now express interest in someone else.
          </p>
          <p style="line-height: 1.6; margin-top: 24px;">
            Warmly,<br />
            <strong>Bader & Danielle</strong><br />
            <strong>1 Plus 1 Leads</strong>
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { success: false, error: result.error.message };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Failed to send interest closed email:", message);
    return { success: false, error: message };
  }
}
