"use client";
import { EventAvailabilityBanner, type AvailableEvent } from "@/components/applicant/event-availability-banner";
import { useStatusPoll } from "@/components/applicant/use-status-poll";
import { useFinalApprovalConfirmation, HeldConnection } from "@/components/applicant/final-approval-confirmation";
import { usePrivateDecisionPrompt } from "@/components/applicant/private-decision-prompt";

import { withdrawalNotice, type WithdrawalNotice } from "@/lib/withdrawal-notice";
import { overviewEvents } from "@/lib/overview-events";
import { terminalConnectionAction, withoutSelectedConnection, unavailableConnection } from "@/lib/connection-refresh";
import { PortalInformation } from "@/components/applicant/portal-information";
import { SupportRibbon } from "@/components/applicant/support-ribbon";
import { ContactGuidance } from "@/components/applicant/contact-guidance";
import { interestCategories, visibleWorkflowReviews, selectedWorkflowReview } from "@/lib/interest-categories";
import type { ReviewNoticeInput } from "@/lib/received-interest-updates";
import { DateOfBirthField } from "@/components/date-of-birth-field";
import { dateOfBirthError, changedDateOfBirth } from "@/lib/date-of-birth";
import { educationOptionsFor, formatEducation } from "@/lib/education";

import { portalView, portalViews, type PortalView } from "@/lib/applicant-portal-view";
import { applicantLoginHref } from "@/lib/applicant-destination";
import { hijabQuestion, hijabOptions, formatHijabResponse, type HijabResponse } from "@/lib/hijab";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ProfileRequirements } from "@/components/applicant/profile-requirements";
import { ReviewDecision } from "@/components/applicant/review-decision";
import { ReviewNextSteps } from "@/components/applicant/review-next-steps";
import { MatchmakerNotifications } from "@/components/applicant/matchmaker-notifications";
import { MatchmakerMatching } from "@/components/applicant/matchmaker-matching";
import { FemaleReviews } from "@/components/applicant/female-reviews";
import { ReceivedInterestRibbon } from "@/components/applicant/received-interest-ribbon";
import { LogoMark } from "@/components/admin/primitives/logo-mark";
import { Ico } from "@/components/admin/primitives/icons";
import { FactList, type Fact } from "@/components/admin/primitives/fact-list";
import { Pill, type Tone } from "@/components/admin/primitives/status-pill";
import { prepareImageFileForUpload } from "@/lib/image-upload";

type DashboardInterest = {
  holdStatus?: "held" | "reopen_available" | null;
  canCloseCommitment?: boolean;
  connectionNotice?: import("../../../convex/contactGate").ConnectionNotice | null;
  approvalNote?: import("../../../convex/contactGate").ApplicantApprovalNote;
  receiptOnly?: boolean;
  femaleWorkflow?: boolean;
  interestId: string;
  canPause?: boolean;
  paused?: boolean;
  direction: "inbound" | "outbound" | "private";
  status: string;
  flowStatus: string;
  visibility: string;
  keepOpenExpiresAt: number | null;
  contactSharedAt: number | null;
  ownInitialDecision?: string | null;
  ownFinalApproval: string;
  canRespond: boolean;
  canFinalApprove: boolean;
  canWithdraw: boolean;
  withdrawalLimit?: number;
  withdrawalCount?: number | null;
  withdrawalsRemaining?: number | null;
  photoDecision: string;
  senderPhotoConsent: "yes" | "no" | null;
  senderPhotoConsentRevokedAt: number | null;
  counterparty: {
    applicantNumber: number | null;
    name?: string;
    age: number;
    gender: string;
    maritalStatus: string | null;
    education: string | null;
    job: string | null;
    ethnicity: string | null;
    prayerCommitment: string | null;
    hijabResponse: string | null;
    requirementsVisible?: boolean;
    spouseRequirement1: string | null;
    spouseRequirement2: string | null;
    spouseRequirement3: string | null;
    photoSharingPermission: string | null;
    imageUrls: string[];
    shareableBio: string | null;
    email: string | null;
    phone: string | null;
    label: string;
    fullProfileVisible: boolean;
  } | null;
};

type DashboardData = {
  eventLogisticsRestricted?: boolean;
  requestedConnectionId?: string | null;
  applicant: {
    status?: string;
    name: string;
    gender: "male" | "female";
    applicantNumber: number | null;
    profileCompletionStatus: string;
    hasPhotos: boolean;
  };
  inbound: DashboardInterest[];
  outbound: DashboardInterest[];
  privateDocumented: DashboardInterest[];
  outboundDeclineCount?: number;
  history?: { interestId: string; status: string; ownDecision: string | null; ownInitialDecision?: string | null; ownFinalApproval?: string }[];
  canSubmitInterest: boolean;
  interestSubmissionLimit: number;
  eventWithdrawalLimit?: number;
  eventWithdrawalCount?: number | null;
  eventWithdrawalsRemaining?: number | null;
  interestSubmissionEventId: string | null;
  interestSubmissions: { interestId: string; status: string }[];
};

type ApplicantEventData = {
  bannerApplicantId?: string;
  bannerCandidates?: AvailableEvent[];
  logisticsRestricted?: boolean;
  upcoming: Array<{
    _id: string;
    title: string;
    location: string;
    startsAt: number;
    endsAt: number;
    status: string;
    canWithdraw?: boolean;
    registration: null | {
      _id: string;
      registrationStatus: string;
      confirmationStatus: string;
      attendanceStatus: string;
      confirmedAt?: number;
      confirmationRequestedAt?: number;
      confirmationExpiresAt?: number;
    };
  }>;
  history: Array<{
    _id: string;
    canWithdraw?: boolean;
    eventReference?: string;
    registrationStatus: string;
    confirmationStatus: string;
    attendanceStatus: string;
    event: null | {
      title: string;
      startsAt: number;
      location: string;
    };
  }>;
};

type PrayerCommitment = "sometimes" | "strive_five" | "always_five" | "five_and_sunnah" | "";
type PhotoSharingPermission = "yes" | "no" | "ask_me_first" | "";

type UploadedImage = {
  storageId: string;
  url: string;
  name: string;
};

type ProfileImagePayload = {
  storageId: string;
  url: string;
};

type ProfileData = {
  archivedAt?: number | null;
  lastRestoredArchivedAt?: number;
  name: string;
  gender: "male" | "female";
  email: string;
  dateOfBirth?: string;
  education: string;
  ethnicity: string;
  imageStorageIds: string[];
  imageUrls: string[];
  images?: ProfileImagePayload[];
  prayerCommitment: PrayerCommitment;
  hijabResponse: HijabResponse;
  spouseRequirement1: string;
  spouseRequirement2: string;
  spouseRequirement3: string;
  shareableBio: string;
  photoSharingPermission: PhotoSharingPermission;
  interestSubmission: string;
  interestSubmissionNumbers: string[];
  applicantNotesToAdmin: string;
  profileCompletionStatus: string;
};

const prayerOptions = [
  { value: "sometimes", label: "I pray sometimes" },
  { value: "strive_five", label: "I strive to pray 5 times a day but sometimes miss" },
  { value: "always_five", label: "I always pray 5 times a day" },
  { value: "five_and_sunnah", label: "I pray 5 times a day and strive to also pray sunnah" },
] as const;

const photoSharingOptions = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

function uploadedImagesFromProfile(registration: {
  imageStorageIds?: string[];
  imageUrls?: string[];
  images?: ProfileImagePayload[];
}) {
  const images = Array.isArray(registration.images)
    ? registration.images
    : (registration.imageStorageIds || []).map((storageId, index) => ({
        storageId,
        url: registration.imageUrls?.[index] || "",
      }));

  return images
    .filter((image) => image.storageId && image.url)
    .map((image, index) => ({
      storageId: image.storageId,
      url: image.url,
      name: `Uploaded image ${index + 1}`,
    }));
}

const statusTone: Record<string, Tone> = {
  accepted: "green",
  active: "green",
  approved: "green",
  contact_shared: "green",
  converted_to_match: "green",
  declined: "rose",
  closed: "rose",
  awaiting_inbound_response: "amber",
  awaiting_final_approvals: "amber",
  kept_open: "amber",
  bio_review: "blue",
  picture_requested: "blue",
  new: "plain",
};

function titleize(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function titleizeValue(value?: string | null) {
  if (!value) return "-";
  return titleize(value);
}

function sectionId(title: string) {
  return title.toLowerCase().replace(/\s+/g, "-");
}

function formatDate(timestamp: number | null) {
  if (!timestamp) return null;
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function StatusBadge({ value }: { value: string }) {
  return <Pill tone={statusTone[value] ?? "plain"}>{titleize(value)}</Pill>;
}

function canConfirmEventRegistration(registration: NonNullable<ApplicantEventData["upcoming"][number]["registration"]>) {
  const confirmationWindowExpired = Boolean(
    registration.confirmationRequestedAt !== undefined &&
      registration.confirmationExpiresAt !== undefined &&
      registration.confirmationExpiresAt < Date.now()
  );

  return Boolean(
      registration.confirmationStatus === "not_confirmed" &&
      !confirmationWindowExpired &&
      (registration.registrationStatus === "pending" ||
        registration.registrationStatus === "approved" ||
        (registration.registrationStatus === "waitlisted" &&
          registration.confirmationRequestedAt !== undefined &&
          registration.confirmationExpiresAt !== undefined))
  );
}

function viewerFinalApprovalFor(interest: DashboardInterest) { return interest.ownFinalApproval; }
function canRespondToInterest(interest: DashboardInterest) { return interest.canRespond; }
function canFinalApproveInterest(interest: DashboardInterest) { return interest.canFinalApprove; }
function canWithdrawInterest(interest: DashboardInterest) { return interest.canWithdraw; }

function canCloseConnection(interest: DashboardInterest) {
  return interest.canCloseCommitment || interest.flowStatus === "contact_shared" || Boolean(interest.contactSharedAt);
}

function profileFactsFor(counterparty: NonNullable<DashboardInterest["counterparty"]>): Fact[] {
  return [
    { label: "Age", value: counterparty.age },
    { label: "Marital", value: titleizeValue(counterparty.maritalStatus) },
    { label: "Education", value: formatEducation(counterparty.education) },
    { label: "Job", value: counterparty.job || "-" },
    { label: "Ethnicity", value: counterparty.ethnicity || "-" },
    { label: "Prayer", value: titleizeValue(counterparty.prayerCommitment) },
    { label: "Hijab", value: formatHijabResponse(counterparty.hijabResponse, counterparty.gender) },
    { label: "Photo permission", value: titleizeValue(counterparty.photoSharingPermission) },
  ];
}

function InterestRow({
  interest,
  selected,
  onSelect,
}: {
  interest: DashboardInterest;
  selected: boolean;
  onSelect: () => void;
}) {
  const counterparty = interest.counterparty;
  if (interest.holdStatus) return <button type="button" className="interest-row" onClick={onSelect} aria-pressed={selected} data-interest-id={interest.interestId}><div className="interest-row-main"><h4>Currently unavailable</h4><p>No response needed · You can explore other connections</p></div></button>;
  if (interest.receiptOnly) return <div className="interest-row" data-interest-id={interest.interestId}><div className="interest-row-main"><h4>Interest sent</h4><p>Your submission has been recorded.</p></div></div>;
  const needsAction = canRespondToInterest(interest) || canFinalApproveInterest(interest);

  return (
    <button
      type="button"
      className={`interest-row ${selected ? "selected" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
      data-interest-id={interest.interestId}
    >
      <div className="interest-row-main">
        <h4>{counterparty?.label ?? "Unknown applicant"}</h4>
        <p>{counterparty ? `${titleize(counterparty.gender)} · age ${counterparty.age}` : "Profile unavailable"}</p>
      </div>
      <div className="interest-row-meta">
        {needsAction && <Pill tone="amber">Action Needed</Pill>}
        <StatusBadge value={interest.flowStatus} />
      </div>
    </button>
  );
}

function ProfileSideCard({
  viewerGender,
  interest,
  onAction,
  busy,
}: {
  viewerGender?: string;
  interest: DashboardInterest | null;
  onAction: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
}) {
  const finalConfirmation = useFinalApprovalConfirmation(interest?.interestId ?? null);
  async function confirmedAction(body: Record<string, unknown>) {
    const confirmed = await finalConfirmation.request(body);
    if (confirmed) await onAction(confirmed);
  }
  if (!interest) {
    return (
      <aside className="interest-detail-panel empty">
        <div className="interest-detail-empty">
          <h4>No profile selected</h4>
          <p>Select an interest to review profile details.</p>
        </div>
      </aside>
    );
  }

  if (interest.holdStatus) return <aside className="interest-detail-panel"><HeldConnection status={interest.holdStatus} busy={busy} onReopen={() => void onAction({ action: "reopen_connection", interestId: interest.interestId })} />{interest.canCloseCommitment && <button type="button" className="btn" disabled={busy} onClick={() => onAction({ action: "close_connection", interestId: interest.interestId })}>Close connection</button>}</aside>;
  const counterparty = interest.counterparty;
  if (!counterparty) {
    return (
      <aside className="interest-detail-panel empty">
        <div className="interest-detail-empty">
          <h4>Profile unavailable</h4>
          <p>This profile could not be loaded.</p>
        </div>
      </aside>
    );
  }

  const viewerFinalApproval =
    viewerFinalApprovalFor(interest);
  const statusBlocksApproval = !!interest.connectionNotice && interest.connectionNotice !== "released" && interest.connectionNotice !== "unconfirmed";
  const canRespond = canRespondToInterest(interest);
  const canFinalApprove = !interest.paused && canFinalApproveInterest(interest);
  const canWithdraw = canWithdrawInterest(interest);
  const withdrawalLimitReached = interest.withdrawalsRemaining === 0;
  const canClose = canCloseConnection(interest);
  const profileFacts = counterparty.fullProfileVisible ? profileFactsFor(counterparty) : [];

  return (
    <aside className="interest-detail-panel">
      <div className="interest-detail-head">
        <div>
          <h3>{counterparty?.label ?? "Unknown applicant"}</h3>
          <p>{titleize(counterparty.gender)}{!counterparty.fullProfileVisible && ` · age ${counterparty.age}`}</p>
        </div>
        <div className="pill-row">
          <StatusBadge value={interest.flowStatus} />
        </div>
      </div>

      {interest.canPause && <button type="button" className="btn" disabled={busy} onClick={() => onAction({ action: interest.paused ? "resume_connection" : "pause_connection", interestId: interest.interestId })}>{interest.paused ? "Resume" : "Pause"}</button>}
      {interest.paused && <p className="notice">This connection is paused.</p>}
      {interest.keepOpenExpiresAt && (
        <p className="notice warning">Keep Open expires {formatDate(interest.keepOpenExpiresAt)}.</p>
      )}

      {(canRespond || canFinalApprove) && (
        <p className="notice warning">This connection is awaiting your review.</p>
      )}

      {interest.flowStatus === "contact_shared" && (
        <p className="notice success">Contact information is available below.</p>
      )}

      {counterparty?.fullProfileVisible && (
        <div className="profile-review-box">
          <h4>Profile details</h4>
          <FactList facts={profileFacts} />
        </div>
      )}

      {counterparty?.fullProfileVisible && counterparty.requirementsVisible && (
        <div className="profile-review-box">
          <ProfileRequirements profile={counterparty} />
        </div>
      )}

      {counterparty?.fullProfileVisible && counterparty.imageUrls.length > 0 && (
        <div className="profile-review-box">
          <h4>Photos</h4>
          <div className="photo-grid">
            {counterparty.imageUrls.map((imageUrl, index) => (
              <div key={`${imageUrl}-${index}`} className="photo-card">
                <Image
                  src={imageUrl}
                  alt={`Profile image ${index + 1}`}
                  width={960}
                  height={720}
                  sizes="(max-width: 900px) 100vw, 52vw"
                  unoptimized
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {interest.senderPhotoConsent && <div className="profile-review-box">
        <h4>Your photo sharing for this interest</h4>
        <p>{interest.senderPhotoConsentRevokedAt ? "Revoked" : interest.senderPhotoConsent === "yes" ? "Photo sharing is allowed with this recipient when this interest is visible to them." : "Your photos are private for this interest."}</p>
        {interest.senderPhotoConsent === "yes" && !interest.senderPhotoConsentRevokedAt && <button type="button" className="btn" disabled={busy} onClick={() => onAction({ action: "revoke_photos", interestId: interest.interestId })}>Revoke photo sharing</button>}
        <p>Previously obtained photos or links cannot be recalled.</p>
      </div>}

      {counterparty?.shareableBio && (
        <div className="bio-box">
          <h4>Bio</h4>
          <p>{counterparty.shareableBio}</p>
        </div>
      )}

      {interest.ownInitialDecision && interest.ownInitialDecision !== "pending" && <p className="notice">Your initial response: {titleize(interest.ownInitialDecision)}.</p>}
      <ReviewDecision decision={viewerFinalApproval} approvalNote={interest.approvalNote} connectionNotice={interest.connectionNotice} />

      {interest.contactSharedAt && counterparty?.email && counterparty.phone && (
        <div className="contact-box">
          <h4>Contact details</h4>
          <ContactGuidance viewerGender={viewerGender} />
          <p>
            <span>Email</span>
            {counterparty.email}
          </p>
          <p>
            <span>Phone</span>
            {counterparty.phone}
          </p>
        </div>
      )}

      {!statusBlocksApproval && (canRespond || canFinalApprove) && <ReviewNextSteps stage={canRespond ? "initial" : "final"} recipientGender={interest.direction === "inbound" ? viewerGender : undefined} />}

      {canRespond && (
        <div className="action-row">
          {!statusBlocksApproval && <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => onAction({ action: "respond", interestId: interest.interestId, decision: "accept" })}
          >
            Accept
          </button>}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => onAction({ action: "respond", interestId: interest.interestId, decision: "keep_open" })}
          >
            Keep Open
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => onAction({ action: "respond", interestId: interest.interestId, decision: "decline" })}
          >
            Decline
          </button>
        </div>
      )}

      {finalConfirmation.warning}
      {canFinalApprove && (
        <div className="action-row">
          {!statusBlocksApproval && <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void confirmedAction({ action: "final_approval", interestId: interest.interestId, approved: true })}
          >
            Final Approval
          </button>}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => onAction({ action: "final_approval", interestId: interest.interestId, approved: false })}
          >
            Decline After Bio
          </button>
        </div>
      )}

      {canWithdraw && (
        <div>
          {withdrawalLimitReached && (
            <p id={`withdrawal-${interest.interestId}`} className="portal-next" aria-live="polite">
              You’ve reached the withdrawal limit for this event. This interest cannot be withdrawn.
            </p>
          )}
        <div className="action-row">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || withdrawalLimitReached}
            aria-describedby={withdrawalLimitReached ? `withdrawal-${interest.interestId}` : undefined}
            onClick={() => {
              const explanation = interest.withdrawalsRemaining != null
                ? ` This uses 1 of your ${interest.withdrawalLimit ?? 3} withdrawals for this event (${interest.withdrawalsRemaining - 1} remaining afterward) and returns any interest slot charged for this interest.`
                : " This returns any interest slot charged for this interest.";
              if (typeof window !== "undefined" && !window.confirm(`Withdraw this interest?${explanation} This cannot be undone.`)) return;
              onAction({ action: "withdraw", interestId: interest.interestId });
            }}
          >
            Withdraw
          </button>
        </div>
        </div>
      )}

      {canClose && (
        <div className="action-row">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              onAction({ action: "close_connection", interestId: interest.interestId });
            }}
          >
            Close Connection
          </button>
        </div>
      )}
    </aside>
  );
}

function Section({
  viewerGender,
  title,
  description,
  interests,
  children,
  reviewIds = [],
  reviewActive = false,
  suppressDetail = false,
  active = true,
  mutualReviewIds = [],
  displayedReviewId,
  requestedConnectionId,
  onAction,
  busy,
}: {
  viewerGender?: string;
  children?: React.ReactNode;
  reviewIds?: string[];
  reviewActive?: boolean;
  suppressDetail?: boolean;
  active?: boolean;
  mutualReviewIds?: string[];
  displayedReviewId?: string | null;
  requestedConnectionId?: string | null;
  title: string;
  description: string;
  interests: DashboardInterest[];
  onAction: (body: Record<string, unknown>) => Promise<void>;
  busy: boolean;
}) {
  const [selectedInterestId, setSelectedInterestId] = useState<string | null>(null);
  const selectedInterest =
    interests.find((interest) => !interest.receiptOnly && interest.interestId === (requestedConnectionId ?? selectedInterestId)) ?? (requestedConnectionId ? null : interests.find(row => !row.receiptOnly) ?? null);

  useEffect(() => {
    if (!interests.length) {
      setSelectedInterestId(null);
      return;
    }
    if (!selectedInterestId || !interests.some((interest) => interest.interestId === selectedInterestId)) {
      setSelectedInterestId(requestedConnectionId ? interests.find(row => row.interestId === requestedConnectionId)?.interestId ?? null : interests[0].interestId);
    }
  }, [interests, selectedInterestId, requestedConnectionId]);

  useEffect(() => {
    if (!active || suppressDetail || reviewActive || !requestedConnectionId || selectedInterest?.interestId !== requestedConnectionId) return;
    const section = document.getElementById(sectionId(title));
    const target = Array.from(section?.querySelectorAll<HTMLButtonElement>("[data-interest-id]") ?? []).find(button => button.dataset.interestId === requestedConnectionId);
    target?.focus();
    target?.scrollIntoView({ block: "center" });
  }, [requestedConnectionId, selectedInterest?.interestId, title, reviewActive, suppressDetail, active]);

  const showDetail = !suppressDetail && !reviewActive && !!selectedInterest;
  const extraReviewIds = [...new Set(reviewIds)].filter(id => !interests.some(row => row.interestId === id));
  const itemCount = interests.length + extraReviewIds.length;
  function selectReview(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("connection");
    url.searchParams.set("femaleReview", id);
    url.hash = sectionId(title);
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  return (
    <section id={sectionId(title)} className="panel applicant-section">
      <div className="panel-head">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <span className="mono">
          {itemCount} item{itemCount === 1 ? "" : "s"}
        </span>
      </div>
      {children}
      {!!extraReviewIds.length && <div className="interest-list">{extraReviewIds.map((id, index) => <button type="button" className={`interest-row ${(displayedReviewId ?? requestedConnectionId) === id ? "selected" : ""}`} key={id} data-interest-id={id} aria-pressed={(displayedReviewId ?? requestedConnectionId) === id} onClick={() => selectReview(id)}><span>Review connection {index + 1}</span>{mutualReviewIds.includes(id) && <Pill tone="amber">Mutual Interest</Pill>}</button>)}</div>}
      <div className={`interest-workspace ${interests.length ? "" : "empty"} ${interests.length && !showDetail ? "list-only" : ""} ${reviewActive ? "review-active" : ""}`}>
        {interests.length ? (
          <>
            <div className="interest-list">
              {interests.map((interest) => (
                <InterestRow
                  key={interest.interestId}
                  interest={interest}
                  selected={interest.interestId === (displayedReviewId ?? requestedConnectionId ?? selectedInterest?.interestId)}
                  onSelect={() => {
                    setSelectedInterestId(interest.interestId);
                    const url = new URL(window.location.href);
                    url.searchParams.delete("femaleReview");
                    url.searchParams.delete("connection");
                    url.searchParams.set(reviewIds.includes(interest.interestId) ? "femaleReview" : "connection", interest.interestId);
                    url.hash = sectionId(title);
                    window.history.pushState(null, "", url);
                    window.dispatchEvent(new PopStateEvent("popstate"));
                  }}
                />
              ))}
            </div>
            {showDetail && selectedInterest && <ProfileSideCard key={selectedInterest.interestId} viewerGender={viewerGender} interest={selectedInterest} onAction={onAction} busy={busy} />}
          </>
        ) : !reviewActive && !itemCount ? (
          <div className="coming-soon compact">
            <div className="lede">Nothing to show right now.</div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default function ApplicantDashboardPage() {
  const privateDecision = usePrivateDecisionPrompt();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<ReviewNoticeInput[] | null>(null);
  const closedHistory = data?.history ?? [];
  const categories = interestCategories(data?.outbound ?? [], data?.privateDocumented ?? [], reviews ?? []);
  const inboundReviews = visibleWorkflowReviews(reviews ?? [], "inbound");
  const outboundReviews = visibleWorkflowReviews(reviews ?? [], "outbound");
  const explicitSelection = !!(selectedReviewId || selectedConnectionId);
  const selectedWorkflowId = selectedWorkflowReview([...inboundReviews, ...outboundReviews], selectedReviewId, explicitSelection);
  const outboundReviewId = outboundReviews.some(row => row.interestId === selectedWorkflowId) ? selectedWorkflowId : null;
  // Unknown/stale explicit links still mount exactly one authoritative recovery panel.
  const inboundReviewId = outboundReviewId ? null : selectedWorkflowId;
  const [eventsData, setEventsData] = useState<ApplicantEventData | null>(null);
  const visibleOverviewEvents = overviewEvents(eventsData?.upcoming ?? [], Date.now());
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [originalDateOfBirth, setOriginalDateOfBirth] = useState<string | undefined>(undefined);
  const archivedAt = profile?.archivedAt;
  const archived = archivedAt != null;
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>([]);
  const [interestRows, setInterestRows] = useState(() => Array.from({ length: 3 }, () => ({ number: "", name: "" })));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [eligibilityError, setEligibilityError] = useState<string | null>(null);
  const [withdrawal, setWithdrawal] = useState<WithdrawalNotice | null>(null);
  const actionInFlight = useRef(false);
  const dashboardRequest = useRef(0);
  const eventsRequest = useRef(0);
  const [eventsFresh, setEventsFresh] = useState(false);
  const hasDashboard = Boolean(data);
  const [view, setView] = useState<PortalView>("overview");
  const [savedProfile, setSavedProfile] = useState("");
  const profileDirty = Boolean(profile && savedProfile && JSON.stringify({ profile, images: uploadedImages }) !== savedProfile);
  const unsavedRef = useRef(false);
  unsavedRef.current = profileDirty || isUploading || isSavingProfile;
  const [expiredLogin, setExpiredLogin] = useState<string | null>(null);
  // Keep the editor mounted across navigation so Back/Forward never loses edits.
  useEffect(() => {
    const sync = () => { setSelectedConnectionId(new URLSearchParams(window.location.search).get("connection")); setSelectedReviewId(new URLSearchParams(window.location.search).get("femaleReview")); setView(portalView(window.location.hash, window.location.search)); setSideOpen(false); };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); };
  }, []);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    if (profileDirty || isUploading || isSavingProfile) window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [profileDirty, isUploading, isSavingProfile]);
  useEffect(() => {
    document.title = portalViews.find(item => item.id === view)!.label + " · Taaruf";
  }, [view]);
  const [sideOpen, setSideOpen] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useState(false);

  const applicantFetch = useCallback(async (url: string, init?: RequestInit) => {
    const loginHref = applicantLoginHref(window.location.pathname + window.location.search + window.location.hash);
    const response = await fetch(url, init);
    if (response.status === 401) {
      if (unsavedRef.current) setExpiredLogin(loginHref);
      else router.replace(loginHref);
    }
    return response;
  }, [router]);

  const onMatchmakerSessionExpired = useCallback(() => {
    const href = applicantLoginHref("/me#matchmaker-matching");
    if (unsavedRef.current) setExpiredLogin(href);
    else router.replace(href);
  }, [router]);

  const clearConnection = useCallback((expected: string) => {
    const next = withoutSelectedConnection(window.location.href, expected);
    if (next === null) return false;
    window.history.replaceState(window.history.state, "", next);
    setSelectedConnectionId(null);
    return true;
  }, []);

  const load = useCallback(async (afterSavedAction = false, background = false, signal?: AbortSignal) => {
    if (!background) setWithdrawal(null);
    const request = ++dashboardRequest.current;
    let requested = new URLSearchParams(window.location.search).get("connection");
    const stillCurrent = () => !signal?.aborted && request === dashboardRequest.current
      && new URLSearchParams(window.location.search).get("connection") === requested;
    if (!background) setIsLoading(true);
    try {
      let selected = requested;
      let response = await applicantFetch("/api/applicant/me" + (selected !== null ? "?connection=" + encodeURIComponent(selected) : ""), { cache: "no-store", signal });
      if (!stillCurrent()) return;
      if (response.status === 401) { setData(null); return; }
      let payload = await response.json();
      if (!stillCurrent()) return;
      if (selected !== null && unavailableConnection(response.status, payload.error)) {
        // Never render cached detail after access has been withdrawn. Reauthorize
        // a plain dashboard, not the closed record, and only clear this selection.
        if (!clearConnection(selected)) return;
        setData(null);
        selected = null;
        requested = null;
        response = await applicantFetch("/api/applicant/me", { cache: "no-store", signal });
        if (!stillCurrent()) return;
        if (response.status === 401) return;
        payload = await response.json();
        if (!stillCurrent()) return;
        if (response.ok) setError("That connection is no longer available. Your other interests are shown below.");
      }
      if (!response.ok) throw new Error(payload.error || "Failed to load dashboard");
      const next: DashboardData = { ...payload, requestedConnectionId: selected };
      setData(next);
      if (background) setError(current => current === "Unable to refresh connection status. Retrying automatically." ? null : current);
      return { data: next, request };
    } catch (err) {
      if (stillCurrent()) {
        setData(null);
        setError(background ? "Unable to refresh connection status. Retrying automatically." : afterSavedAction
          ? "Your decision was saved, but the dashboard could not refresh. Reload the page to see the latest status; do not submit the decision again."
          : err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (request === dashboardRequest.current) setIsLoading(false);
    }
  }, [applicantFetch, clearConnection]);

  useEffect(() => {
    const requests = dashboardRequest;
    void load();
    const refresh = () => { if (!document.hidden) void load(); };
    window.addEventListener("focus", refresh);
    window.addEventListener("applicant-interest-updated", refresh);
    return () => { ++requests.current; window.removeEventListener("focus", refresh); window.removeEventListener("applicant-interest-updated", refresh); };
  }, [load]);

  useStatusPoll(async signal => {
    if (actionInFlight.current || isLoading) return true;
    return Boolean(await load(false, true, signal));
  });

  useEffect(() => {
    if (!hasDashboard || busy) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | null = null;
    async function refresh() {
      if (stopped || active) return;
      clearTimeout(timer);
      if (document.hidden) { timer = setTimeout(refresh, 3000); return; }
      active = new AbortController();
      try {
        const response = await applicantFetch("/api/applicant/interest-eligibility", { cache: "no-store", signal: active.signal });
        if (stopped) return;
        if (response.status === 401) return;
        if (!response.ok) throw new Error("Availability refresh failed");
        const eligibility = await response.json();
        if (stopped) return;
        setWithdrawal(current => current && current.eventId === eligibility.interestSubmissionEventId ? current : null);
        setData(current => current ? { ...current, ...eligibility, outboundDeclineCount: current.interestSubmissionEventId === eligibility.interestSubmissionEventId ? current.outboundDeclineCount : 0 } : current);
        setEligibilityError(null);
      } catch {
        if (!stopped) setEligibilityError("Unable to refresh interest availability. Submitting is paused while we reconnect.");
      } finally {
        active = null;
        if (!stopped) timer = setTimeout(refresh, 3000);
      }
    }
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stopped = true;
      clearTimeout(timer);
      active?.abort();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
    // Poll only eligibility; do not refetch the profile or write touchSession.
  }, [hasDashboard, busy, applicantFetch]);

  useEffect(() => {
    setInterestRows(Array.from({ length: 3 }, () => ({ number: "", name: "" })));
  }, [data?.interestSubmissionEventId]);

  const loadProfile = useCallback(async () => {
    setIsProfileLoading(true);
    try {
      const response = await applicantFetch("/api/applicant/profile", { cache: "no-store" });
      if (response.status === 401) {
        return;
      }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to load profile");
      const registration = payload.registration;
      setOriginalDateOfBirth(registration.dateOfBirth);
      const loadedProfile = {
        ...registration,
        interestSubmissionNumbers: ((registration.interestSubmissionNumbers || []) as Array<string | number>).map((value) => String(value)),
      };
      const images = uploadedImagesFromProfile(registration);
      setProfile(loadedProfile);
      setUploadedImages(images);
      setSavedProfile(JSON.stringify({ profile: loadedProfile, images }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProfileLoading(false);
    }
  }, [applicantFetch]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const loadEvents = useCallback(async (afterSavedAction = false) => {
    const request = ++eventsRequest.current;
    setEventsFresh(false);
    try {
      const response = await applicantFetch("/api/applicant/events", { cache: "no-store" });
      if (response.status === 401) {
        return;
      }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to load events");
      if (request !== eventsRequest.current) return;
      setEventsData(payload); setEventsFresh(true);
    } catch (err) {
      if (request === eventsRequest.current) { setEventsData(null); setError(afterSavedAction ? "Your decision was saved, but event information could not refresh. Reload the page; do not submit the decision again." : err instanceof Error ? err.message : String(err)); }
    }
  }, [applicantFetch]);

  useEffect(() => {
    void loadEvents();
    const refresh = () => { if (!document.hidden) void loadEvents(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loadEvents]);



  async function runAction(body: Record<string, unknown>) {
    if (archived || actionInFlight.current) return false;
    const decision = await privateDecision.request(body);
    if (!decision) return false;
    if (actionInFlight.current) return false;
    actionInFlight.current = true;
    const before = data;
    setWithdrawal(null);
    body = decision;
    ++dashboardRequest.current; ++eventsRequest.current;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await applicantFetch("/api/applicant/interests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (response.status === 409) await load();
        throw new Error(payload.error || "Action failed");
      }
      privateDecision.completed();
      if (body.action === "submit_number" && payload.existingInbound) {
        const incoming = payload.existingInbound;
        if (typeof incoming.interestId !== "string" || !["connection", "femaleReview"].includes(incoming.route)) throw new Error("Refresh your interests and try again.");
        setMessage(payload.message);
        const url = new URL(window.location.href);
        url.searchParams.delete("connection");
        url.searchParams.delete("femaleReview");
        url.searchParams.set(incoming.route, incoming.interestId);
        url.hash = "applicant-interests";
        window.history.pushState({}, "", url);
        window.dispatchEvent(new PopStateEvent("popstate"));
        // Existing dashboard/review endpoints reauthorize this exact ID on load.
        await Promise.all([load(), loadEvents()]);
        return false; // Not a submission: preserve the entered details and quota.
      }
      if (body.action !== "withdraw") setMessage(body.action === "submit_number" && data?.applicant.gender === "female"
        ? "Your interest has been submitted for admin review. An admin will review it before sharing it with the brother."
        : typeof payload.message === "string" ? payload.message : "Updated.");
      const terminalId = terminalConnectionAction(body);
      if (terminalId) {
        clearConnection(terminalId);
        // Discard stale private detail immediately, even if the refresh fails.
        setData(null);
      }
      const [refreshed] = await Promise.all([load(true), loadEvents(true)]);
      // A newer refresh wins; never resurrect an older receipt.
      if (body.action === "withdraw" && before && refreshed
        && refreshed.request === dashboardRequest.current) {
        setWithdrawal(withdrawalNotice(before, refreshed.data, String(body.interestId)));
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  }

  const lookupRequests = useRef([0, 0, 0]);
  useEffect(() => { lookupRequests.current = lookupRequests.current.map(n => n + 1); setInterestRows(rows => rows.map(row => ({ ...row, name: "" }))); }, [data?.interestSubmissionEventId, data?.canSubmitInterest]);
  async function lookupName(index: number) {
    const number = interestRows[index].number;
    const eventId = data?.interestSubmissionEventId;
    const requestId = ++lookupRequests.current[index];
    if (!number || !eventId || !data?.canSubmitInterest) return;
    try {
      const response = await fetch("/api/applicant/interests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lookup_name", applicantNumber: Number(number), expectedEventId: eventId }) });
      const result = await response.json();
      if (lookupRequests.current[index] !== requestId) return;
      setInterestRows(rows => rows.map((row, i) => i === index && row.number === number ? { ...row, name: response.ok ? result.firstName ?? "" : "" } : row));
      if (!response.ok || !result.firstName) setMessage("Applicant details could not be verified. Check the applicant number.");
    } catch { if (lookupRequests.current[index] === requestId) setMessage("Unable to check the name. Please try again."); }
  }

  async function submitNumber(event: React.FormEvent<HTMLFormElement>, index: number) {
    event.preventDefault();
    if (busy || eligibilityError || !data?.canSubmitInterest || !data.interestSubmissionEventId) return;
    const row = interestRows[index];
    if (await runAction({ action: "submit_number", expectedEventId: data.interestSubmissionEventId, applicantNumber: Number(row.number) })) {
      setInterestRows(Array.from({ length: 3 }, () => ({ number: "", name: "" })));
    }
  }

  async function registerForEvent(eventId: string) {
    if (archived || busy || !eventsFresh) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await applicantFetch("/api/applicant/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", eventId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Event registration failed");
      setEventsData(current => current ? { ...current, bannerCandidates: current.bannerCandidates?.filter(event => event._id !== eventId) } : current);
      setMessage(payload.result?.registrationStatus === "waitlisted"
        ? "You are on this event’s waitlist. A place is not reserved; if one opens, your registration will move to Pending for review."
        : payload.result?.registrationStatus === "pending"
          ? "Event registration received. Your attendance is pending approval."
          : "Your event registration is already recorded. Check its status below.");
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function withdrawEventParticipation(eventRegistrationId: string) {
    if (busy || !eventsFresh || !window.confirm("Withdraw from this event? Your place or waitlist position will be released. This does not request a refund.")) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await applicantFetch("/api/applicant/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "withdraw", eventRegistrationId }),
      });
      await response.json();
      if (!response.ok) throw new Error("Unable to withdraw. Refresh your event status and try again, or contact support.");
      setMessage("You have withdrawn from this event. Your place or waitlist position has been released.");
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      await loadEvents();
    } finally {
      setBusy(false);
    }
  }

  async function confirmEventParticipation(eventRegistrationId: string) {
    if (archived) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const response = await applicantFetch("/api/applicant/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", eventRegistrationId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Event confirmation failed");
      setMessage("Your response has been recorded. Check your event registration status below; confirmation does not grant approval.");
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleImageUpload(files: FileList | null) {
    if (!files?.length) return;

    const remainingSlots = 3 - uploadedImages.length;
    if (remainingSlots <= 0) {
      setError("You can upload up to 3 images.");
      return;
    }

    setIsUploading(true);
    setMessage(null);
    setError(null);

    try {
      const chosenFiles = Array.from(files).slice(0, remainingSlots);
      const newImages: UploadedImage[] = [];

      for (const file of chosenFiles) {
        const preparedFile = await prepareImageFileForUpload(file);
        const result = await applicantFetch("/api/photos/upload", {
          method: "POST",
          headers: {
            "Content-Type": preparedFile.type || "application/octet-stream",
            "x-upload-context": "session",
          },
          body: preparedFile,
        });

        if (!result.ok) {
          throw new Error(`Failed to upload ${preparedFile.name}`);
        }

        const { storageId } = await result.json();
        newImages.push({
          storageId,
          url: URL.createObjectURL(preparedFile),
          name: preparedFile.name,
        });
      }

      setUploadedImages((current) => [...current, ...newImages]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsUploading(false);
    }
  }

  function removeImage(storageId: string) {
    setUploadedImages((current) => current.filter((image) => image.storageId !== storageId));
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || archived) return;
    const birthdayChange = changedDateOfBirth(profile.dateOfBirth, originalDateOfBirth);
    if (birthdayChange !== undefined) {
      const birthdayError = dateOfBirthError(birthdayChange);
      if (birthdayError) { setError(birthdayError); return; }
    }

    setIsSavingProfile(true);
    setMessage(null);
    setError(null);

    if (profile.photoSharingPermission !== "yes" && profile.photoSharingPermission !== "no") {
      setError("Please choose Yes or No for photo sharing. Your photos remain private until you choose Yes for a permitted recipient.");
      setIsSavingProfile(false);
      return;
    }

    if (uploadedImages.length < 1 || uploadedImages.length > 3) {
      setError("Please upload between 1 and 3 photos.");
      setIsSavingProfile(false);
      return;
    }

    try {
      const response = await applicantFetch("/api/applicant/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ethnicity: profile.ethnicity,
          education: profile.education,
          ...(birthdayChange !== undefined ? { dateOfBirth: birthdayChange } : {}),
          imageStorageIds: uploadedImages.map((image) => image.storageId),
          prayerCommitment: profile.prayerCommitment,
          hijabResponse: profile.hijabResponse,
          spouseRequirement1: profile.spouseRequirement1,
          spouseRequirement2: profile.spouseRequirement2,
          spouseRequirement3: profile.spouseRequirement3,
          shareableBio: profile.shareableBio,
          photoSharingPermission: profile.photoSharingPermission,
          interestSubmission: profile.interestSubmission,
          interestSubmissionNumbers: profile.interestSubmissionNumbers
            .map((value) => Number(value))
            .filter((value) => Number.isInteger(value) && value > 0),
          applicantNotesToAdmin: profile.applicantNotesToAdmin,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to save profile");
      setMessage("Your profile has been saved.");
      await Promise.all([load(), loadProfile()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function logout() {
    if ((profileDirty || isUploading || isSavingProfile) && !window.confirm("Leave without saving your profile changes?")) return;
    await fetch("/api/applicant/logout", { method: "POST" });
    router.replace("/login");
  }

  function toggleSide() {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches) {
      setSideOpen((open) => !open);
    } else {
      setSideCollapsed((collapsed) => !collapsed);
    }
  }

  if (isLoading && !data) {
    return (
      <main data-admin className="min-h-screen">
        <div className="content">
          <div className="coming-soon">
            <div className="lede">Loading...</div>
          </div>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main data-admin className="min-h-screen">
        <div className="content">
          <div role="status" aria-live="polite">{message && <p className="notice success">{message}</p>}</div>
          <p className="notice error">{error ?? "Unable to load dashboard."}</p>
          <button type="button" className="btn" onClick={() => { setError(null); void load(); }}>Reload dashboard</button>
        </div>
      </main>
    );
  }

  const initials = data.applicant.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const completedProfile = data.applicant.profileCompletionStatus === "completed";
  const hijabLabel = hijabQuestion(profile?.gender);


  return (
    <main data-admin>
      {privateDecision.dialog}
      <div className={`shell applicant-shell ${sideCollapsed ? "collapsed" : ""}`}>
        <div className={`side-backdrop ${sideOpen ? "open" : ""}`} onClick={() => setSideOpen(false)} />
        <aside className={`side ${sideOpen ? "open" : ""} ${sideCollapsed ? "collapsed" : ""}`}>
          <div className="brand">
            <LogoMark />
            <div>
              <div className="brand-name">Taaruf</div>
              <div className="brand-tag">Applicant</div>
            </div>
          </div>
          <nav className="side-nav">
            <div className="nav-section">
              <h5>Portal</h5>
              {portalViews.map(item => <a key={item.id} className={`nav-item ${view === item.id ? "active" : ""}`} href={item.href} aria-current={view === item.id ? "page" : undefined} onClick={() => setSideOpen(false)}>
                <span className="icon">{item.id === "overview" ? Ico.dash : item.id === "profile" ? Ico.people : Ico.heart}</span>
                <span>{item.label}</span>
              </a>)}
            </div>
            <div className="nav-section">
              <h5>Account</h5>
              <button type="button" className="nav-item" onClick={logout}>
                <span className="icon">{Ico.close}</span>
                <span>Log out</span>
              </button>
            </div>
          </nav>
          <div className="side-foot">
            <div className="avatar">{initials || "A"}</div>
            <div>
              <div style={{ color: "var(--ink)", fontWeight: 500, fontSize: 12 }}>{data.applicant.name}</div>
              <div style={{ fontSize: 10, color: "var(--mute)" }}>
                Applicant #{data.applicant.applicantNumber ?? "-"}
              </div>
            </div>
          </div>
        </aside>

        <div className="main">
          <div className="topbar">
            <button className="hamburger" onClick={toggleSide} aria-label="Toggle menu">
              {Ico.hamburger}
            </button>
            <div className="crumb">
              <span>Taaruf</span>
              <span style={{ color: "var(--line)" }}>›</span>
              <span>Applicant</span>
              <span style={{ color: "var(--line)" }}>›</span>
              <span className="now">{portalViews.find(item => item.id === view)!.label}</span>
            </div>
            <div className="topbar-actions">
              <button type="button" className="btn" onClick={logout}>
                Log Out
              </button>
            </div>
          </div>

          <div className="content">
            {eventsFresh && !archived && !data.eventLogisticsRestricted && !eventsData?.logisticsRestricted && eventsData?.bannerApplicantId && <EventAvailabilityBanner key={eventsData.bannerApplicantId} applicantId={eventsData.bannerApplicantId} events={eventsData.bannerCandidates ?? []} busy={busy} onRegister={registerForEvent} />}
            <div className="page-head">
              <div>
                <h1>
                  {view === "overview" ? <>Assalāmu <em>ʿalaykum</em>, {data.applicant.name}.</> : portalViews.find(item => item.id === view)!.label}
                </h1>
                <p>
                  Applicant #{data.applicant.applicantNumber ?? "-"} · {titleize(data.applicant.gender)} portal
                </p>
              </div>
            </div>

            <nav className="portal-pages" aria-label="Applicant pages">
              {portalViews.map(item => <a key={item.id} href={item.href} className={`btn ${view === item.id ? "btn-primary" : ""}`} aria-current={view === item.id ? "page" : undefined}>{item.label}</a>)}
            </nav>
            {expiredLogin && <p role="alert" className="notice error">Your session expired. Your unsaved changes remain on this page. <a href={expiredLogin}>Sign in again</a> before continuing; leaving this page will discard unsaved changes.</p>}
            {profileDirty && view !== "profile" && <p className="notice">Your unsaved profile changes are kept here. <a href="#profile">Return to My Profile</a> to save.</p>}
            <div role="status" aria-live="polite" aria-atomic="true">{message && <p className="notice success">{message}</p>}</div>
            <div role="status" aria-live="polite" aria-atomic="true">
              {withdrawal && withdrawal.applicantNumber === data.applicant.applicantNumber
                && withdrawal.eventId === data.interestSubmissionEventId && (
                <p className="notice warning withdrawal-ribbon" data-testid="withdrawal-ribbon">{withdrawal.text}</p>
              )}
            </div>
            {error && <p role="alert" className="notice error">{error}</p>}
            {!archived && <section aria-label="Your notifications" className="applicant-section">
              {(eventsData?.upcoming || []).filter(event => eventsFresh && !busy && !data.eventLogisticsRestricted && !eventsData?.logisticsRestricted && !eligibilityError && event.registration && canConfirmEventRegistration(event.registration)).map(event => <section className="interest-invitation" key={event._id}><div className="interest-invitation-copy"><h2>Event response requested</h2><p>Please review your event registration. Responding does not grant event approval.</p></div><a className="btn btn-primary" href="#events">Review event registration</a></section>)}
              <ReceivedInterestRibbon interests={[...data.inbound, ...data.outbound, ...data.privateDocumented]} approved={data.applicant.status === "approved"} onReviews={setReviews} />
              {data.applicant.status === "approved" && <MatchmakerNotifications />}
            </section>}
            {view === "information" && <PortalInformation gender={data.applicant.gender} />}
            {view === "matchmaker" && <MatchmakerMatching viewerGender={data.applicant.gender} archived={archived} onSessionExpired={onMatchmakerSessionExpired} />}
            <div hidden={view !== "overview"} id="overview">
            <div className="stats">
              <div className="stat">
                <h4>Inbound</h4>
                <div className="big">{data.inbound.length}</div>
                <div className="sub">
                  <span>Interests received</span>
                </div>
              </div>
              <div className="stat">
                <h4>Outbound</h4>
                <div className="big">{data.applicant.gender === "female" && data.applicant.status === "approved" && !archived && reviews === null ? "—" : categories.outbound.length}</div>
                <div className="sub">
                  <span>Visible interests sent</span>
                </div>
              </div>
              {data.applicant.gender === "female" && <div className="stat"><h4>Private</h4><div className="big">{data.applicant.status === "approved" && !archived && reviews === null ? "—" : categories.privateDocumented.length}</div><div className="sub">Documented for admins</div></div>}
              <div className="stat">
                <h4>Status</h4>
                <div className="big">{data.inbound.length + categories.outbound.length + categories.privateDocumented.length}</div>
                <div className="sub">
                  <span>Total interest records</span>
                </div>
              </div>
            </div>

            <section id="events" className="panel applicant-section">
              <div className="panel-head">
                <div>
                  <h3>Events</h3>
                  <p>{data.eventLogisticsRestricted || eventsData?.logisticsRestricted ? "Event details and registration are unavailable for your profile. Your registration history is retained." : "Register for upcoming events and review your event history."}</p>
                </div>
              </div>
              <div className="interest-list">
                {data.eventLogisticsRestricted || eventsData?.logisticsRestricted || eligibilityError ? (
                  <p role="status">Event details are unavailable.</p>
                ) : visibleOverviewEvents.length ? (
                  visibleOverviewEvents.map((event) => (
                    <div key={event._id} className="interest-row" style={{ alignItems: "center" }}>
                      <div className="interest-row-main">
                        <h4>{event.title}</h4>
                        <p>
                          {formatDate(event.startsAt)} · {event.location}
                        </p>
                      </div>
                      <div className="interest-row-meta">
                        {event.registration ? (
                          <>
                            <StatusBadge value={event.registration.registrationStatus} />
                            {event.canWithdraw && event.startsAt > Date.now() && (
                              <button type="button" className="btn" disabled={busy || !eventsFresh} onClick={() => withdrawEventParticipation(event.registration!._id)}>Withdraw</button>
                            )}
                            {canConfirmEventRegistration(event.registration) ? (
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={busy || archived}
                                onClick={() => confirmEventParticipation(event.registration!._id)}
                              >
                                Confirm
                              </button>
                            ) : null}
                          </>
                        ) : (
                          <button type="button" className="btn btn-primary" disabled={busy || archived} onClick={() => registerForEvent(event._id)}>
                            Register
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="coming-soon compact">
                    <div className="lede">No upcoming events.</div>
                  </div>
                )}
              </div>
              {(eventsData?.history || []).length > 0 && (
                <div className="profile-review-box" style={{ marginTop: 16 }}>
                  <h4>Event history</h4>
                  <div className="interest-list">
                    {eventsData?.history.map((row) => (
                      <div key={row._id} className="interest-row">
                        <div className="interest-row-main">
                          <h4>{!data.eventLogisticsRestricted && !eventsData?.logisticsRestricted && !eligibilityError ? row.event?.title ?? row.eventReference ?? "Event registration" : row.eventReference ?? "Event registration"}</h4>
                          <p>{!data.eventLogisticsRestricted && !eventsData?.logisticsRestricted && !eligibilityError && row.event ? `${formatDate(row.event.startsAt)} · ${row.event.location}` : "Details unavailable"}</p>
                        </div>
                        <div className="interest-row-meta">
                          <StatusBadge value={row.registrationStatus} />
                          <StatusBadge value={row.attendanceStatus} />
                          {row.canWithdraw && (!row.event || row.event.startsAt > Date.now()) && (
                            <button type="button" className="btn" disabled={busy || !eventsFresh} onClick={() => withdrawEventParticipation(row._id)}>Withdraw</button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <p className="portal-next"><a href="#applicant-interests">Review applicant interests</a> · <a href="#profile">Update my profile</a></p>
            </div>
            <div hidden={view !== "interests"} id="applicant-interests">
            <p className="portal-next">Before submitting or responding to an interest, please read the <a href="#information">Information tab</a> to understand the matching process.</p>

            <div className="panel interest-submit-panel">
              <div className="panel-head">
                <div>
                  <h3>Submit Interest</h3>
                  <p aria-live="polite">{!archived && data.canSubmitInterest
                    ? "Enter the applicant's number. Their first name appears automatically. Maximum 3 interests per event."
                    : "Interest submissions will open after being approved and checked in for the next event"}</p>
                </div>
              </div>
              {eligibilityError && <p role="status" className="notice error">{eligibilityError}</p>}
              {!archived && data.canSubmitInterest && [0, 1, 2].map(index => {
                const submitted = data.interestSubmissions?.[index];
                return <form key={index} onSubmit={event => submitNumber(event, index)} className="applicant-number-form" aria-label={`Interest ${index + 1}`}>
                  <div className="field">
                    <label htmlFor={`interest-number-${index}`}>Interest {index + 1} · Applicant #</label>
                    <input id={`interest-number-${index}`} type="number" min="1" step="1" inputMode="numeric" onBlur={() => lookupName(index)} required disabled={busy || Boolean(eligibilityError) || Boolean(submitted)}
                      placeholder={submitted ? "Submitted" : "Applicant #"} value={submitted ? "" : interestRows[index].number}
                      onChange={event => { lookupRequests.current[index]++; setInterestRows(rows => rows.map((row, i) => i === index ? { ...row, number: event.target.value, name: "" } : row)); }} />
                  </div>
                  <div className="field">
                    <label htmlFor={`interest-name-${index}`}>First name</label>
                    <input id={`interest-name-${index}`} readOnly maxLength={200} disabled={busy || Boolean(eligibilityError) || Boolean(submitted)} placeholder="First name"
                      value={submitted ? "" : interestRows[index].name}
                      onChange={event => setInterestRows(rows => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={busy || Boolean(eligibilityError) || Boolean(submitted)}>
                    {submitted ? "Submitted" : "Submit interest"}
                  </button>
                </form>;
              })}
            </div>

            </div>
            <div hidden={view !== "profile"}>
              <section id="profile" className="panel applicant-section">
                <div className="panel-head">
                  <div>
                    <h2>My Profile</h2>
                    <p>Edit your date of birth, education, ethnicity, photos and matching profile here.</p>
                  </div>
                  <Pill tone={completedProfile ? "green" : "amber"}>
                    {titleize(data.applicant.profileCompletionStatus)}
                  </Pill>
                </div>
                {isProfileLoading || !profile ? (
                  <div className="coming-soon compact">
                    <div className="lede">Loading profile...</div>
                  </div>
                ) : (
                  <form onSubmit={saveProfile} className="profile-form">
                    {archived && <p>Archived profile details are read-only.</p>}
                    <fieldset disabled={archived} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                    <div className="profile-grid two profile-basics">
                    <DateOfBirthField hideHelp originalValue={originalDateOfBirth} value={profile.dateOfBirth} onChange={(dateOfBirth) => setProfile({ ...profile, dateOfBirth })} />
                      <div className="field">
                        <label htmlFor="education">Education level *</label>
                        <select id="education" value={profile.education || ""}
                          onChange={(event) => setProfile({ ...profile, education: event.target.value })} required>
                          <option value="">Select education level</option>
                          {educationOptionsFor(profile.education).map(({ value, label }) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="ethnicity">Ethnicity *</label>
                        <input
                          id="ethnicity"
                          value={profile.ethnicity}
                          onChange={(event) => setProfile({ ...profile, ethnicity: event.target.value })}
                          placeholder="e.g. Arab, South Asian, Somali"
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="prayerCommitment">Prayer commitment *</label>
                        <select
                          id="prayerCommitment"
                          value={profile.prayerCommitment}
                          onChange={(event) => setProfile({ ...profile, prayerCommitment: event.target.value as PrayerCommitment })}
                        >
                          <option value="">Select one</option>
                          {prayerOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="hijabResponse">{hijabLabel} *</label>
                        <select
                          id="hijabResponse"
                          value={profile.hijabResponse}
                          onChange={(event) => setProfile({ ...profile, hijabResponse: event.target.value as HijabResponse })}
                        >
                          <option value="">Select one</option>
                          {hijabOptions(profile.gender, profile.hijabResponse).map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="photoSharingPermission">Photo sharing permission *</label>
                        <select
                          id="photoSharingPermission"
                          value={profile.photoSharingPermission === "yes" || profile.photoSharingPermission === "no" ? profile.photoSharingPermission : ""}
                          onChange={(event) => setProfile({ ...profile, photoSharingPermission: event.target.value as PhotoSharingPermission })}
                        >
                          <option value="">Select one</option>
                          {photoSharingOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="photo-upload-box">
                      <div>
                        <h4>Pictures *</h4>
                        <p>Upload up to 3 images. At least 1 is required. Photos are not shared without permission.</p>
                      </div>
                      <div className="field">
                        <input
                          id="photos"
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(event) => {
                            void handleImageUpload(event.target.files);
                            event.currentTarget.value = "";
                          }}
                          disabled={isUploading || uploadedImages.length >= 3}
                        />
                      </div>
                      <div className="mono">{isUploading ? "Uploading..." : `${uploadedImages.length} / 3 uploaded`}</div>
                      {uploadedImages.length > 0 && (
                        <div className="photo-grid">
                          {uploadedImages.map((image) => (
                            <div key={image.storageId} className="photo-card">
                              <Image src={image.url} alt={image.name} width={320} height={128} unoptimized />
                              <div>
                                <p>{image.name}</p>
                                <button type="button" className="btn btn-sm" onClick={() => removeImage(image.storageId)}>
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="profile-grid three">
                      {[0, 1, 2].map((index) => {
                        const keys = ["spouseRequirement1", "spouseRequirement2", "spouseRequirement3"] as const;
                        const key = keys[index];
                        return (
                          <div className="field" key={key}>
                            <label htmlFor={key}>Top spouse requirement {index + 1} *</label>
                            <input
                              id={key}
                              value={profile[key]}
                              onChange={(event) => setProfile({ ...profile, [key]: event.target.value })}
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="field">
                      <label htmlFor="shareableBio">Shareable bio *</label>
                      <textarea
                        id="shareableBio"
                        value={profile.shareableBio}
                        onChange={(event) => setProfile({ ...profile, shareableBio: event.target.value })}
                        rows={6}
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="applicantNotesToAdmin">Anything you want the admin team to know?</label>
                      <textarea
                        id="applicantNotesToAdmin"
                        value={profile.applicantNotesToAdmin}
                        onChange={(event) => setProfile({ ...profile, applicantNotesToAdmin: event.target.value })}
                        rows={4}
                        placeholder="Optional note for the admin team"
                      />
                    </div>

                    <div className="profile-actions">
                      <button type="submit" className="btn btn-primary" disabled={isSavingProfile || isUploading}>
                        {isSavingProfile ? "Saving..." : "Save Profile"}
                      </button>
                    </div>
                    </fieldset>
                  </form>
                )}
              </section>

            </div>
            <div hidden={view !== "interests"} className="applicant-sections">
              {(!!closedHistory.length || (Number.isSafeInteger(data.outboundDeclineCount) && (data.outboundDeclineCount ?? 0) > 0)) && <section className="panel applicant-section" aria-label="Closed connections"><div className="panel-head"><h3>Closed connections</h3></div><div style={{ padding: 20 }}>{Number.isSafeInteger(data.outboundDeclineCount) && (data.outboundDeclineCount ?? 0) > 0 && <p>{data.outboundDeclineCount === 1 ? "Your outbound interest has been closed. May Allah provide what is best for you." : `${data.outboundDeclineCount} of your outbound interests have been closed. May Allah provide what is best for you.`}</p>}{closedHistory.map((item, index) => <div key={item.interestId}><h4>Connection {index + 1}</h4><p>This connection is closed. No further response is needed.</p>{item.ownInitialDecision && item.ownInitialDecision !== "pending" && <p>Your initial response: {titleize(item.ownInitialDecision)}.</p>}{item.ownFinalApproval && item.ownFinalApproval !== "pending" && <p>Your final approval: {titleize(item.ownFinalApproval)}.</p>}{item.ownDecision && item.ownDecision !== "pending" && item.ownDecision !== "closed" && <p>Your decision: {titleize(item.ownDecision)}.</p>}</div>)}</div></section>}
              <Section
                title="Inbound Interests"
                viewerGender={data.applicant.gender}
                description="People who expressed interest in you."
                requestedConnectionId={selectedReviewId ?? selectedConnectionId}
                interests={data.inbound.filter(row => !inboundReviews.some(review => review.interestId === row.interestId))}
                reviewIds={inboundReviews.map(row => row.interestId)}
                mutualReviewIds={inboundReviews.filter(row => row.mutualInterest).map(row => row.interestId)}
                displayedReviewId={inboundReviewId}
                active={view === "interests"}
                reviewActive={!!inboundReviewId}
                suppressDetail={!!selectedWorkflowId}
                onAction={async body => { await runAction(body); }}
                busy={busy || archived}
              >
                {!archived && data.applicant.status === "approved" && inboundReviewId && <FemaleReviews key={inboundReviewId} inline interestId={inboundReviewId} focusOnSelect={selectedReviewId === inboundReviewId} active={view === "interests"} />}
              </Section>
              {data.applicant.gender === "female" && data.applicant.status === "approved" && !archived && reviews === null ? <p role="status">Loading interest categories…</p> : <>
              <Section
                title="Outbound Interests"
                description="Visible interests you sent."
                requestedConnectionId={selectedReviewId ?? selectedConnectionId}
                interests={categories.outbound}
                viewerGender={data.applicant.gender}
                reviewIds={outboundReviews.map(row => row.interestId)}
                mutualReviewIds={outboundReviews.filter(row => row.mutualInterest).map(row => row.interestId)}
                displayedReviewId={outboundReviewId}
                active={view === "interests"}
                reviewActive={!!outboundReviewId}
                suppressDetail={!!selectedWorkflowId}
                onAction={async body => { await runAction(body); }}
                busy={busy || archived}
              >
                {!archived && data.applicant.status === "approved" && outboundReviewId && <FemaleReviews key={outboundReviewId} inline interestId={outboundReviewId} focusOnSelect={selectedReviewId === outboundReviewId} active={view === "interests"} />}
              </Section>
              {data.applicant.gender === "female" && (
                <Section
                  active={view === "interests"}
                  suppressDetail={!!selectedWorkflowId}
                  title="Private Documented Interests"
                  description="Interests you documented for yourself and the admin team. These remain private until the team creates a recipient-specific review."
                  requestedConnectionId={selectedReviewId ?? selectedConnectionId}
                  interests={categories.privateDocumented}
                  onAction={async body => { await runAction(body); }}
                  busy={busy || archived}
                />
              )}
              </>}
            </div>
            <SupportRibbon />
          </div>
        </div>
      </div>
    </main>
  );
}
